import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Minus, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { t } from '../lib/i18n';
import { usePageSeo } from '../lib/seo';
import { AdSlot } from '../components/AdSlot';
import { SeoFaq } from '../components/SeoFaq';

const PRESETS = [
  { label: 'CBSE / ICSE', pct: 75 },
  { label: 'Maharashtra HSC / MU', pct: 75 },
  { label: 'AKTU', pct: 75 },
  { label: 'VTU', pct: 85 },
  { label: 'Delhi University', pct: 67 },
];

const ATTENDANCE_FAQS = [
  {
    question: 'How does NightOwl calculate how many classes I can safely bunk?',
    answer:
      'Using your attended classes, total held classes, and university/board target percentage, NightOwl computes floor((attended - target * total) / target) to give the exact consecutive classes you can miss without dropping below the target.',
  },
  {
    question: 'What if my attendance is currently below 75% or 85%?',
    answer:
      'The calculator immediately shows the exact number of consecutive classes you must attend without missing to reach your target, plus an optional upcoming-classes projection slider.',
  },
];

function computeAttendanceMetrics(attended: number, total: number, targetPercent: number) {
  const safeTotal = Math.max(0, total);
  const safeAttended = Math.max(0, Math.min(attended, safeTotal));
  const target = Math.max(1, Math.min(99, targetPercent)) / 100;
  const currentPct = safeTotal > 0 ? (safeAttended / safeTotal) * 100 : 100;

  if (currentPct >= targetPercent) {
    const safeBunk = Math.max(0, Math.floor((safeAttended - target * safeTotal) / target));
    const status: 'safe' | 'borderline' | 'shortage' = safeBunk <= 1 ? 'borderline' : 'safe';
    return { currentPct, safeBunk, needed: 0, status };
  }
  const needed = Math.max(1, Math.ceil((target * safeTotal - safeAttended) / (1 - target)));
  return { currentPct, safeBunk: 0, needed, status: 'shortage' as const };
}

export const AttendancePage: React.FC = () => {
  usePageSeo({
    title: '75% & 85% Attendance & Safe-Bunk Calculator | NightOwl',
    description:
      'Calculate exact safe bunks or consecutive classes needed for CBSE, Mumbai University, AKTU, VTU (85%), and DU (67%) with subject-wise +1/-1 trackers.',
    faqs: ATTENDANCE_FAQS,
  });

  const {
    prefs,
    attendanceSubjects,
    setAttendanceSubjects,
    activeSubjects,
    addCustomCourseSubject,
    toggleCourseSubject,
    openSettings,
  } = useStudy();
  const at = t(prefs.uiLanguage).attendance;
  const [attended, setAttended] = useState(28);
  const [total, setTotal] = useState(35);
  const [targetPercent, setTargetPercent] = useState(75);
  const [upcomingPlanned, setUpcomingPlanned] = useState(10);
  const [newSubjectName, setNewSubjectName] = useState('');

  const quick = useMemo(
    () => computeAttendanceMetrics(attended, total, targetPercent),
    [attended, total, targetPercent]
  );

  const projectedPct = useMemo(() => {
    const t = total + upcomingPlanned;
    const a = attended + upcomingPlanned;
    return t > 0 ? (a / t) * 100 : 100;
  }, [attended, total, upcomingPlanned]);

  const addSubject = () => {
    const name = newSubjectName.trim();
    if (!name) return;
    addCustomCourseSubject(name);
    setNewSubjectName('');
  };

  const markSubject = (id: string, attendedClass: boolean) => {
    setAttendanceSubjects((prev) =>
      prev.map((s) =>
        s.id !== id
          ? s
          : {
              ...s,
              attended: s.attended + (attendedClass ? 1 : 0),
              total: s.total + 1,
            }
      )
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="mb-6">
        <p className="text-xs font-medium text-[var(--accent)] mb-1">
          {at.tag}
        </p>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
          {at.title}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-3xl">
          {at.subtitle}
        </p>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setTargetPercent(p.pct)}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              targetPercent === p.pct
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {p.label} ({p.pct}%)
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Instant Calculator */}
        <section className="lg:col-span-5 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
          <h2 className="text-base font-bold text-[var(--text-primary)]">{at.quickTitle}</h2>

          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">{at.attendedLabel}</span>
              <input
                type="number"
                min={0}
                value={attended}
                onChange={(e) => setAttended(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-mono-nums font-bold text-[var(--text-primary)]"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">{at.totalLabel}</span>
              <input
                type="number"
                min={0}
                value={total}
                onChange={(e) => setTotal(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-mono-nums font-bold text-[var(--text-primary)]"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">{at.targetLabel}</span>
              <input
                type="number"
                min={1}
                max={99}
                value={targetPercent}
                onChange={(e) => setTargetPercent(Math.max(1, Math.min(99, Number(e.target.value) || 75)))}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-mono-nums font-bold text-[var(--text-primary)]"
              />
            </label>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--text-muted)]">{at.currentPctLabel}</span>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                  quick.status === 'safe'
                    ? 'text-[var(--status-ok)]'
                    : quick.status === 'borderline'
                      ? 'text-[var(--status-warn)]'
                      : 'text-[var(--status-bad)]'
                }`}
              >
                {quick.status === 'safe' && <CheckCircle2 className="w-3.5 h-3.5" />}
                {quick.status === 'borderline' && <AlertTriangle className="w-3.5 h-3.5" />}
                {quick.status === 'shortage' && <ShieldAlert className="w-3.5 h-3.5" />}
                {quick.status === 'safe'
                  ? at.safeLabel
                  : quick.status === 'borderline'
                    ? at.borderlineLabel
                    : at.shortageLabel}
              </span>
            </div>

            <div className="text-4xl font-extrabold font-mono-nums text-[var(--text-primary)]">
              {quick.currentPct.toFixed(1)}%
            </div>

            <p className="text-sm text-[var(--text-secondary)]">
              {quick.needed > 0 ? (
                prefs.uiLanguage === 'hinglish' ? (
                  <>
                    Bina bunk maare lagatar <strong className="font-mono-nums text-[var(--status-bad)]">{quick.needed}</strong> lectures attend kar tab {targetPercent}% banega!
                  </>
                ) : (
                  <>
                    No more bunking—attend <strong className="font-mono-nums text-[var(--status-bad)]">{quick.needed}</strong> straight classes to survive {targetPercent}%.
                  </>
                )
              ) : prefs.uiLanguage === 'hinglish' ? (
                <>
                  Scene set hai! Agle <strong className="font-mono-nums text-[var(--status-ok)]">{quick.safeBunk}</strong> lectures aaram se bunk maar sakta hai, {targetPercent}% safe rahega.
                </>
              ) : (
                <>
                  Chill! You can safely bunk <strong className="font-mono-nums text-[var(--status-ok)]">{quick.safeBunk}</strong> upcoming {quick.safeBunk === 1 ? 'class' : 'classes'} and stay above {targetPercent}%.
                </>
              )}
            </p>
          </div>

          {/* Semester Projection */}
          <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)]">
                If you attend the next <strong className="font-mono-nums text-[var(--text-primary)]">{upcomingPlanned}</strong> classes:
              </span>
              <span className="font-mono-nums font-bold text-[var(--accent)]">
                {projectedPct.toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              value={upcomingPlanned}
              onChange={(e) => setUpcomingPlanned(Number(e.target.value))}
              className="w-full accent-[var(--accent)] cursor-pointer"
            />
          </div>
        </section>

        {/* Subject-wise Tracker */}
        <section className="lg:col-span-7 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-bold text-[var(--text-primary)]">{at.trackerTitle}</h2>
                <button
                  type="button"
                  onClick={() => openSettings('profile')}
                  className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {at.editSubjects}
                </button>
              </div>
              <p className="text-xs text-[var(--text-muted)]">{at.trackerHint}</p>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addSubject()}
                placeholder={at.addPlaceholder}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
              />
              <button
                type="button"
                onClick={addSubject}
                className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                {at.addBtn}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {attendanceSubjects.map((sub) => {
              const m = computeAttendanceMetrics(sub.attended, sub.total, sub.targetPercent || targetPercent);
              return (
                <div
                  key={sub.id}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-bold text-[var(--text-primary)] truncate">{sub.name}</span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          m.status === 'safe'
                            ? 'text-[var(--status-ok)]'
                            : m.status === 'borderline'
                              ? 'text-[var(--status-warn)]'
                              : 'text-[var(--status-bad)]'
                        }`}
                      >
                        {m.status === 'safe' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {m.status === 'borderline' && <AlertTriangle className="w-3.5 h-3.5" />}
                        {m.status === 'shortage' && <ShieldAlert className="w-3.5 h-3.5" />}
                        <span className="font-mono-nums">{m.currentPct.toFixed(1)}%</span>
                      </span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] font-mono-nums">
                      {sub.attended}/{sub.total} attended ·{' '}
                      {m.needed > 0 ? `Need ${m.needed} straight` : `Safe to bunk ${m.safeBunk}`}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => markSubject(sub.id, true)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--status-ok)]/40 bg-[var(--status-ok)]/10 px-3 py-2 text-xs font-semibold text-[var(--status-ok)] hover:bg-[var(--status-ok)]/20 cursor-pointer min-h-[40px]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {at.attendedBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => markSubject(sub.id, false)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--status-bad)]/40 bg-[var(--status-bad)]/10 px-3 py-2 text-xs font-semibold text-[var(--status-bad)] hover:bg-[var(--status-bad)]/20 cursor-pointer min-h-[40px]"
                    >
                      <Minus className="w-3.5 h-3.5" />
                      {at.missedBtn}
                    </button>
                    <button
                      type="button"
                      disabled={activeSubjects.length <= 1}
                      onClick={() => toggleCourseSubject(sub.name)}
                      aria-label={`Remove ${sub.name}`}
                      title={activeSubjects.length <= 1 ? 'Keep at least 1 subject' : `Remove ${sub.name}`}
                      className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--status-bad)] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div className="mt-8">
        <AdSlot slotLabel="Attendance Calculator Sponsor" />
      </div>
      <SeoFaq faqs={ATTENDANCE_FAQS} />
    </div>
  );
};
