import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { getSupabaseClient } from '../lib/supabase';
import { getClientId } from '../lib/storage';
import { usePageSeo } from '../lib/seo';
import { OwlMascot } from '../components/OwlMascot';
import { AdSlot } from '../components/AdSlot';
import { SeoFaq } from '../components/SeoFaq';

const POMODORO_FAQS = [
  {
    question: 'Does the Pomodoro timer stay accurate if I switch tabs or lock my phone?',
    answer:
      'Yes. NightOwl calculates remaining time against real wall-clock timestamps rather than relying purely on background tick intervals, so tab throttling never slows down your session.',
  },
  {
    question: 'How do Rain, White Noise, Brown Noise, and Binaural sounds work offline?',
    answer:
      'All four ambient layers are synthesized directly in your browser using the Web Audio API with zero external MP3 downloads, making them instant and 100% offline-capable.',
  },
  {
    question: 'How is the live owls studying counter powered?',
    answer:
      'When connected with Supabase Realtime Presence, NightOwl tracks active study sessions across students in real time and falls back cleanly to local mode when offline.',
  },
];

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysLocal(base: Date, delta: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const PomodoroPage: React.FC = () => {
  usePageSeo({
    title: 'Pomodoro Study Room & Ambient Focus Mixer | NightOwl',
    description:
      'Distraction-free Pomodoro timer with Web Audio ambient sounds (Rain, Brown Noise, Binaural Drone), GitHub-style study streak heatmap, and live owls studying counter.',
    faqs: POMODORO_FAQS,
  });

  const { pomodoroStats, setPomodoroStats } = useStudy();

  const [focusMins, setFocusMins] = useState(25);
  const [breakMins, setBreakMins] = useState(5);
  const [phase, setPhase] = useState<'focus' | 'break'>('focus');
  const [taskLabel, setTaskLabel] = useState('Physics — Chapter Revision');
  const [running, setRunning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [fullscreen, setFullscreen] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [owlsOnline, setOwlsOnline] = useState(1);
  const [presenceLive, setPresenceLive] = useState(false);

  // Ambient Sound Mixer state (0..1)
  const [muted, setMuted] = useState(false);
  const [volumes, setVolumes] = useState({
    rain: 0,
    white: 0,
    brown: 0,
    binaural: 0,
  });

  const endAtRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainsRef = useRef<{
    master: GainNode;
    rain: GainNode;
    white: GainNode;
    brown: GainNode;
    binaural: GainNode;
  } | null>(null);

  // Play gentle completion chime using Web Audio
  const playChime = () => {
    try {
      const ctx = audioCtxRef.current || new AudioContext();
      audioCtxRef.current = ctx;
      if (ctx.state === 'suspended') void ctx.resume();
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.001, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.14 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.6);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.65);
      });
    } catch {
      // Ignore audio errors
    }
  };

  // Initialize Web Audio ambient synthesis lazily on first slider move
  const ensureAudioGraph = () => {
    if (gainsRef.current) return gainsRef.current;
    const ctx = audioCtxRef.current || new AudioContext();
    audioCtxRef.current = ctx;
    if (ctx.state === 'suspended') void ctx.resume();

    const master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(ctx.destination);

    // Create 3-second noise buffer
    const bufferSize = ctx.sampleRate * 3;
    const whiteBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const whiteData = whiteBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      whiteData[i] = Math.random() * 2 - 1;
    }

    // White Noise
    const whiteSrc = ctx.createBufferSource();
    whiteSrc.buffer = whiteBuf;
    whiteSrc.loop = true;
    const whiteFilter = ctx.createBiquadFilter();
    whiteFilter.type = 'lowpass';
    whiteFilter.frequency.value = 6000;
    const whiteGain = ctx.createGain();
    whiteGain.gain.value = 0;
    whiteSrc.connect(whiteFilter).connect(whiteGain).connect(master);
    whiteSrc.start();

    // Rain (bandpass + soft highpass filtered noise)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = whiteBuf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1100;
    rainFilter.Q.value = 0.65;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter).connect(rainGain).connect(master);
    rainSrc.start();

    // Brown Noise (integrated random walk buffer)
    const brownBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const brownData = brownBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const w = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * w) / 1.02;
      brownData[i] = lastOut * 3.5;
    }
    const brownSrc = ctx.createBufferSource();
    brownSrc.buffer = brownBuf;
    brownSrc.loop = true;
    const brownGain = ctx.createGain();
    brownGain.gain.value = 0;
    brownSrc.connect(brownGain).connect(master);
    brownSrc.start();

    // Soft Binaural Focus Drone (200Hz L, 206Hz R -> 6Hz Theta/Alpha calm)
    const oscL = ctx.createOscillator();
    const oscR = ctx.createOscillator();
    oscL.frequency.value = 180;
    oscR.frequency.value = 186;
    const panL = ctx.createStereoPanner();
    const panR = ctx.createStereoPanner();
    panL.pan.value = -0.8;
    panR.pan.value = 0.8;
    const binauralGain = ctx.createGain();
    binauralGain.gain.value = 0;
    oscL.connect(panL).connect(binauralGain);
    oscR.connect(panR).connect(binauralGain);
    binauralGain.connect(master);
    oscL.start();
    oscR.start();

    gainsRef.current = { master, rain: rainGain, white: whiteGain, brown: brownGain, binaural: binauralGain };
    return gainsRef.current;
  };

  useEffect(() => {
    const anyActive = Object.values(volumes).some((v) => v > 0);
    if (!anyActive && !gainsRef.current) return;
    const g = ensureAudioGraph();
    if (audioCtxRef.current?.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    g.master.gain.value = muted ? 0 : 1;
    g.rain.gain.value = volumes.rain * 0.25;
    g.white.gain.value = volumes.white * 0.14;
    g.brown.gain.value = volumes.brown * 0.35;
    g.binaural.gain.value = volumes.binaural * 0.08;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [volumes, muted]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  // Supabase Realtime Presence ("X owls studying right now")
  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) {
      setOwlsOnline(1);
      setPresenceLive(false);
      return;
    }
    const channel = sb.channel('nightowl-study-room', {
      config: { presence: { key: getClientId() } },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const count = Math.max(1, Object.keys(state).length);
        setOwlsOnline(count);
        setPresenceLive(true);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ online_at: new Date().toISOString(), running });
        }
      });

    return () => {
      void sb.removeChannel(channel);
    };
  }, [running]);

  // Timestamp-accurate timer loop
  useEffect(() => {
    if (!running) {
      endAtRef.current = null;
      return;
    }
    if (!endAtRef.current) {
      endAtRef.current = Date.now() + secondsLeft * 1000;
    }

    const tick = () => {
      if (!endAtRef.current) return;
      const diff = Math.max(0, Math.ceil((endAtRef.current - Date.now()) / 1000));
      setSecondsLeft(diff);

      if (diff <= 0) {
        setRunning(false);
        endAtRef.current = null;
        playChime();

        if (alertsEnabled && 'Notification' in window && Notification.permission === 'granted') {
          new Notification('NightOwl Timer Complete', {
            body: phase === 'focus' ? `Great focus on "${taskLabel}"! Take a ${breakMins}m break.` : 'Break finished! Ready for the next round?',
          });
        }

        if (phase === 'focus') {
          setCelebrating(true);
          const date = todayStr();
          setPomodoroStats((prev) => {
            const existing = prev.dailyLogs[date] || { date, minutes: 0, sessions: 0 };
            const updatedLogs = {
              ...prev.dailyLogs,
              [date]: {
                date,
                minutes: existing.minutes + focusMins,
                sessions: existing.sessions + 1,
              },
            };
            // Compute streak
            let streak = 0;
            const now = new Date();
            for (let i = 0; i < 365; i++) {
              const key = addDaysLocal(now, -i);
              if ((updatedLogs[key]?.minutes || 0) > 0) streak += 1;
              else break;
            }
            return {
              dailyLogs: updatedLogs,
              totalMinutes: prev.totalMinutes + focusMins,
              bestStreak: Math.max(prev.bestStreak, streak),
            };
          });
          setPhase('break');
          setSecondsLeft(breakMins * 60);
        } else {
          setPhase('focus');
          setSecondsLeft(focusMins * 60);
        }
      }
    };

    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [running, phase, focusMins, breakMins, taskLabel, alertsEnabled, secondsLeft, setPomodoroStats]);

  const toggleStart = () => {
    setCelebrating(false);
    if (!running) {
      endAtRef.current = Date.now() + secondsLeft * 1000;
    }
    setRunning((r) => !r);
  };

  const resetTimer = (nextPhase: 'focus' | 'break' = phase) => {
    setRunning(false);
    endAtRef.current = null;
    setPhase(nextPhase);
    setSecondsLeft((nextPhase === 'focus' ? focusMins : breakMins) * 60);
  };

  const enableNotifications = async () => {
    if ('Notification' in window) {
      const perm = await Notification.requestPermission();
      setAlertsEnabled(perm === 'granted');
    }
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        // Fallback to overlay mode
      }
      setFullscreen(true);
    } else {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore
      }
      setFullscreen(false);
    }
  };

  // Stats & 12-week Heatmap
  const stats = useMemo(() => {
    const today = todayStr();
    const todayMins = pomodoroStats.dailyLogs[today]?.minutes || 0;
    const now = new Date();
    let weekMins = 0;
    for (let i = 0; i < 7; i++) {
      const key = addDaysLocal(now, -i);
      weekMins += pomodoroStats.dailyLogs[key]?.minutes || 0;
    }
    let currentStreak = 0;
    for (let i = 0; i < 365; i++) {
      const key = addDaysLocal(now, -i);
      if ((pomodoroStats.dailyLogs[key]?.minutes || 0) > 0) currentStreak += 1;
      else if (i > 0) break;
    }
    return { todayMins, weekMins, currentStreak, bestStreak: Math.max(pomodoroStats.bestStreak, currentStreak) };
  }, [pomodoroStats]);

  const heatmapDays = useMemo(() => {
    const now = new Date();
    const days: Array<{ date: string; minutes: number }> = [];
    for (let i = 83; i >= 0; i--) {
      const d = addDaysLocal(now, -i);
      days.push({ date: d, minutes: pomodoroStats.dailyLogs[d]?.minutes || 0 });
    }
    return days;
  }, [pomodoroStats]);

  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className={fullscreen ? 'fixed inset-0 z-50 bg-[var(--bg-canvas)] overflow-y-auto p-6 flex items-center justify-center' : 'max-w-7xl mx-auto px-4 sm:px-6 py-8'}>
      <div className="w-full max-w-6xl mx-auto">
        {!fullscreen && (
          <div className="no-print mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-[var(--accent)] mb-1">
                Deep Focus · Timestamp Accurate · Web Audio Synthesis
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
                Pomodoro Study Room & Streak Tracker
              </h1>
            </div>

            <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)]">
              <Users className="w-4 h-4 text-[var(--accent)]" />
              <span className="font-mono-nums">
                {presenceLive ? `${owlsOnline} owls studying right now` : '1 owl (you)'}
              </span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Timer Card */}
          <section className="lg:col-span-7 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 flex flex-col items-center text-center">
            <div className="w-full flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                <button
                  type="button"
                  onClick={() => resetTimer('focus')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    phase === 'focus'
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Focus ({focusMins}m)
                </button>
                <button
                  type="button"
                  onClick={() => resetTimer('break')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    phase === 'break'
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Break ({breakMins}m)
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={enableNotifications}
                  aria-label="Enable completion notification"
                  className={`p-2 rounded-xl border border-[var(--border-hairline)] cursor-pointer ${
                    alertsEnabled ? 'text-[var(--accent)] bg-[var(--accent-soft)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Bell className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label="Toggle fullscreen study mode"
                  className="p-2 rounded-xl border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <OwlMascot mood={celebrating ? 'celebrate' : running ? 'thinking' : 'calm'} size={76} />

            {celebrating && (
              <p className="mt-2 text-xs font-semibold text-[var(--status-ok)]">
                Session complete! Streak & heatmap updated.
              </p>
            )}

            <div className="mt-4 text-6xl sm:text-7xl font-extrabold font-mono-nums tracking-tight text-[var(--text-primary)]">
              {minsDisplay}:{secsDisplay}
            </div>

            <input
              type="text"
              value={taskLabel}
              onChange={(e) => setTaskLabel(e.target.value)}
              aria-label="Current study task label"
              placeholder="What are you studying right now?"
              className="mt-5 w-full max-w-md text-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
            />

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={toggleStart}
                className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-7 py-3.5 text-sm font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer min-h-[48px]"
              >
                {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{running ? 'Pause' : 'Start Focus'}</span>
              </button>
              <button
                type="button"
                onClick={() => resetTimer(phase)}
                aria-label="Reset timer"
                className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer min-h-[48px]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset</span>
              </button>
            </div>

            {/* Duration Presets & Custom Inputs */}
            <div className="mt-6 pt-5 border-t border-[var(--border-hairline)] w-full flex flex-wrap items-center justify-center gap-3 text-xs">
              {[
                { f: 25, b: 5, label: '25 / 5 Classic' },
                { f: 50, b: 10, label: '50 / 10 Deep' },
                { f: 45, b: 15, label: '45 / 15 Exam' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setFocusMins(preset.f);
                    setBreakMins(preset.b);
                    setRunning(false);
                    setPhase('focus');
                    setSecondsLeft(preset.f * 60);
                  }}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
              <label className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                Focus:
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={focusMins}
                  onChange={(e) => {
                    const v = Math.max(1, Math.min(120, Number(e.target.value) || 25));
                    setFocusMins(v);
                    if (!running && phase === 'focus') setSecondsLeft(v * 60);
                  }}
                  className="w-14 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-center font-mono-nums text-[var(--text-primary)]"
                />
                m
              </label>
            </div>
          </section>

          {/* Right Column: Ambient Mixer + Heatmap */}
          <div className="lg:col-span-5 space-y-6">
            {/* Web Audio Ambient Sound Mixer */}
            <section className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">Ambient Sound Mixer</h2>
                  <p className="text-xs text-[var(--text-muted)]">Synthesized live via Web Audio · Zero MP3 downloads</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute ambient audio' : 'Mute ambient audio'}
                  className="p-2 rounded-xl border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                >
                  {muted ? <VolumeX className="w-4 h-4 text-[var(--status-bad)]" /> : <Volume2 className="w-4 h-4 text-[var(--accent)]" />}
                </button>
              </div>

              {(
                [
                  { key: 'rain', label: 'Night Rain', desc: 'Filtered gentle rainfall' },
                  { key: 'brown', label: 'Brown Noise', desc: 'Deep low-rumble focus blanket' },
                  { key: 'white', label: 'White Noise', desc: 'Crisp room-masking hiss' },
                  { key: 'binaural', label: 'Soft Binaural Drone', desc: '180Hz / 186Hz alpha hum' },
                ] as const
              ).map((track) => (
                <label key={track.key} className="block space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {track.label} <span className="font-normal text-[var(--text-muted)]">· {track.desc}</span>
                    </span>
                    <span className="font-mono-nums text-[var(--text-secondary)]">
                      {Math.round(volumes[track.key] * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(volumes[track.key] * 100)}
                    onChange={(e) =>
                      setVolumes((v) => ({ ...v, [track.key]: Number(e.target.value) / 100 }))
                    }
                    className="w-full accent-[var(--accent)] cursor-pointer"
                  />
                </label>
              ))}
            </section>

            {/* Streak Stats & Activity Heatmap */}
            <section className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-[var(--text-primary)]">Study Streak & Activity</h2>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                  <div className="text-lg font-extrabold font-mono-nums text-[var(--text-primary)]">
                    {stats.todayMins}m
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">Today</div>
                </div>
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                  <div className="text-lg font-extrabold font-mono-nums text-[var(--text-primary)]">
                    {stats.weekMins}m
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">This Week</div>
                </div>
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                  <div className="text-lg font-extrabold font-mono-nums text-[var(--accent)]">
                    {stats.bestStreak}d
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">Best Streak</div>
                </div>
              </div>

              <div>
                <div className="text-[11px] text-[var(--text-muted)] mb-2">Last 12 Weeks Focus Heatmap</div>
                <div className="grid grid-cols-12 gap-1.5">
                  {heatmapDays.map((day) => {
                    const level =
                      day.minutes === 0
                        ? 'bg-[var(--bg-canvas)]'
                        : day.minutes < 30
                          ? 'bg-[var(--accent)]/30'
                          : day.minutes < 90
                            ? 'bg-[var(--accent)]/65'
                            : 'bg-[var(--accent)]';
                    return (
                      <div
                        key={day.date}
                        title={`${day.date}: ${day.minutes} mins`}
                        className={`aspect-square rounded-[4px] border border-[var(--border-hairline)] ${level}`}
                      />
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        </div>

        {!fullscreen && (
          <>
            <div className="mt-8">
              <AdSlot slotLabel="Pomodoro Room Sponsor" />
            </div>
            <SeoFaq faqs={POMODORO_FAQS} />
          </>
        )}
      </div>
    </div>
  );
};
