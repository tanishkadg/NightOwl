import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  BellRing,
  BookOpen,
  CalendarCheck,
  Camera,
  Check,
  CheckCircle2,
  Cloud,
  Eye,
  FileCheck2,
  GraduationCap,
  Layers,
  MessageCircle,
  MessageSquareHeart,
  Palette,
  Plus,
  Settings,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { getTodayNudgeCount } from '../lib/notifications';
import { t } from '../lib/i18n';
import { isSupabaseConfigured, signInWithGoogle, signOutUser } from '../lib/supabase';
import type {
  BoardOption,
  ClassOption,
  FontScale,
  MediumOption,
  StreamOption,
  ThemeId,
} from '../types/nightowl';
import { FeedbackModal } from './FeedbackModal';
import { PWAInstallButton } from './PWAControls';

const THEMES: Array<{ id: ThemeId; label: string; bg: string; accent: string; dark: boolean }> = [
  { id: 'navy', label: 'NightOwl Navy', bg: '#0B1120', accent: '#FACC15', dark: true },
  { id: 'amoled', label: 'AMOLED Black', bg: '#000000', accent: '#FACC15', dark: true },
  { id: 'light', label: 'Crisp Daylight', bg: '#F8FAFC', accent: '#EAB308', dark: false },
  { id: 'sepia', label: 'Warm Paper', bg: '#F4ECD8', accent: '#B45309', dark: false },
  { id: 'forest', label: 'Forest Focus', bg: '#0B1612', accent: '#FACC15', dark: true },
  { id: 'lavender', label: 'Lavender Dusk', bg: '#EEE9F8', accent: '#7C3AED', dark: false },
  { id: 'sunset', label: 'Sunset Study', bg: '#1C101B', accent: '#F59E0B', dark: true },
  { id: 'cyberpunk', label: 'Cyberpunk Neon', bg: '#09091B', accent: '#22D3EE', dark: true },
];

const ACCENT_PRESETS: Array<{ label: string; hex: string }> = [
  { label: 'Gold', hex: '#FACC15' },
  { label: 'Sky Blue', hex: '#38BDF8' },
  { label: 'Emerald', hex: '#10B981' },
  { label: 'Rose Pink', hex: '#F43F5E' },
  { label: 'Violet', hex: '#8B5CF6' },
  { label: 'Orange', hex: '#F97316' },
];

const FONT_SCALES: Array<{ id: FontScale; label: string; px: string }> = [
  { id: 'small', label: 'Small', px: '14px' },
  { id: 'default', label: 'Default', px: 'Device' },
  { id: 'large', label: 'Large', px: '18px' },
  { id: 'xl', label: 'Extra Large', px: '20px' },
];

const BOARDS: BoardOption[] = [
  'CBSE',
  'ICSE',
  'Maharashtra State Board',
  'UP Board',
  'Bihar Board',
  'Rajasthan',
  'Gujarat',
  'Tamil Nadu',
  'Karnataka',
  'West Bengal',
  'University/College',
  'Other',
];

const CLASSES: ClassOption[] = ['9th', '10th', '11th', '12th', 'FY', 'SY', 'TY'];

const STREAMS: StreamOption[] = [
  'Science PCM',
  'Science PCB',
  'Commerce',
  'Arts/Humanities',
  'Engineering',
  'General',
];

const MEDIUMS: MediumOption[] = ['English', 'Hindi', 'Marathi', 'Hinglish'];

export const Navbar: React.FC = () => {
  const {
    profile,
    setProfile,
    prefs,
    setPrefs,
    quota,
    user,
    displayModalOpen,
    setDisplayModalOpen,
    settingsTab,
    setSettingsTab,
    openSettings,
    cloudModalOpen,
    setCloudModalOpen,
    availableSubjects,
    activeSubjects,
    toggleCourseSubject,
    addCustomCourseSubject,
    resetCourseSubjects,
    setFeedbackModalOpen,
    notificationPermission,
    toggleFunnyReminders,
    sendTestFunnyNotification,
  } = useStudy();
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [customSubjectInput, setCustomSubjectInput] = useState('');
  const copy = t(prefs.uiLanguage);

  const handleAddCustomSubject = () => {
    const clean = customSubjectInput.trim();
    if (!clean) return;
    addCustomCourseSubject(clean);
    setCustomSubjectInput('');
  };

  const navItems = [
    { to: '/exam-planner', label: copy.nav.planner, short: 'Planner', icon: CalendarCheck },
    { to: '/textbooks', label: copy.nav.textbooks, short: 'Books', icon: BookOpen },
    { to: '/doubt-solver', label: copy.nav.doubt, short: 'Doubt', icon: Camera },
    { to: '/mock-tests', label: copy.nav.mocks, short: 'Mocks', icon: FileCheck2 },
    { to: '/quiz-maker', label: copy.nav.quizzes, short: 'Quiz', icon: Layers },
    { to: '/pomodoro', label: copy.nav.pomodoro, short: 'Focus', icon: Timer },
    { to: '/attendance-calculator', label: copy.nav.attendance, short: 'Attend', icon: CheckCircle2 },
    { to: '/chat', label: copy.nav.chat, short: 'Chat', icon: MessageCircle },
  ];

  const handleGoogleSync = async () => {
    const res = await signInWithGoogle();
    if (!res.ok && res.message) {
      setCloudMessage(res.message);
    }
  };

  return (
    <>
      <header className="no-print sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Wordmark with Uploaded NightOwl Emblem */}
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] rounded-lg"
          >
            <span className="w-8 h-8 rounded-xl overflow-hidden border border-[var(--border-hairline)] bg-[#0d162a] shrink-0 flex items-center justify-center">
              <img
                src="/nightowl-emblem.png"
                alt="NightOwl logo"
                className="w-full h-full object-cover"
              />
            </span>
            <span>NightOwl</span>
          </Link>

          {/* Zone 2: Concise Single-Line Tool Links */}
          <nav
            aria-label="Primary tools"
            className="hidden md:flex items-center gap-4 lg:gap-5 text-xs lg:text-sm font-medium overflow-x-auto no-scrollbar"
          >
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                    isActive
                      ? 'text-[var(--accent)] border-[var(--accent)] font-semibold'
                      : 'text-[var(--text-secondary)] border-transparent hover:text-[var(--text-primary)] hover:border-[var(--border-hairline)]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: Unified Settings Gear Button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => openSettings('profile')}
              aria-label="Open Settings"
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] hover:border-[var(--accent)]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <Settings className="w-4 h-4 text-[var(--accent)]" />
              <span>{copy.displaySettings}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Compact Active Profile Badge + Quick Vibe Toggle under Header */}
      <div className="no-print border-b border-[var(--border-hairline)]/70 bg-[var(--bg-surface)]/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => openSettings('profile')}
            className="inline-flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer text-left"
          >
            <GraduationCap className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
            <span className="font-semibold text-[var(--text-primary)]">
              {profile.classYear} {profile.stream}
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">•</span>
            <span>{profile.board}</span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">•</span>
            <span>{profile.medium}</span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">•</span>
            <span className="font-semibold text-[var(--accent)] underline underline-offset-2">
              {copy.editLabel}
            </span>
          </button>

          <div className="flex items-center gap-3 shrink-0">
            <div
              role="group"
              aria-label="Language vibe toggle"
              className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 text-[11px] font-semibold"
            >
              <button
                type="button"
                onClick={() => setPrefs((p) => ({ ...p, uiLanguage: 'en' }))}
                className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                  prefs.uiLanguage === 'en'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setPrefs((p) => ({ ...p, uiLanguage: 'hinglish' }))}
                className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                  prefs.uiLanguage === 'hinglish'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Hinglish
              </button>
            </div>

            <button
              type="button"
              onClick={() => openSettings('display')}
              className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
            >
              <Eye className="w-3 h-3 text-[var(--accent)]" />
              <span>
                {copy.eyeShieldLabel} {prefs.blueLightFilter ? copy.on : copy.off}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Mobile tool navigation"
        className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 backdrop-blur-md"
      >
        <div className="flex items-center overflow-x-auto no-scrollbar h-14 px-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `min-w-[66px] flex-1 shrink-0 flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium transition-colors ${
                    isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                  }`
                }
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span className="truncate max-w-full px-1">{item.short}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Unified Settings Modal (Course Profile + Display & Eye Care) */}
      {displayModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setDisplayModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-2.5">
                <Settings className="w-5 h-5 text-[var(--accent)]" />
                <h2 className="text-lg font-bold text-[var(--text-primary)]">Settings</h2>
              </div>
              <button
                type="button"
                onClick={() => setDisplayModalOpen(false)}
                aria-label="Close settings"
                className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Clean Two-Tab Switcher */}
            <div className="mt-4 grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setSettingsTab('profile')}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer min-h-[40px] ${
                  settingsTab === 'profile'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                <span>My Course & Profile</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsTab('display')}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer min-h-[40px] ${
                  settingsTab === 'display'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Palette className="w-3.5 h-3.5 shrink-0" />
                <span>Display & Eye Care</span>
              </button>
            </div>

            {/* Tab 1: My Course & Profile */}
            {settingsTab === 'profile' && (
              <div className="mt-5 space-y-5">
                <p className="text-xs text-[var(--text-secondary)]">
                  Auto-saved locally. Planner, Mock Tests, PYQs, and NightOwl Chat personalize to your profile below.
                </p>

                <label className="block">
                  <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1.5">
                    Your Name / Nickname
                  </span>
                  <input
                    type="text"
                    maxLength={40}
                    value={profile.studentName || ''}
                    onChange={(e) => setProfile((p) => ({ ...p, studentName: e.target.value }))}
                    placeholder="e.g. Tanishka, Aarav (leave blank for Bro / Dost)"
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)] min-h-[44px]"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block">
                    <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1.5">
                      Board / University
                    </span>
                    <select
                      value={profile.board}
                      onChange={(e) => setProfile((p) => ({ ...p, board: e.target.value as BoardOption }))}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-medium text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)] min-h-[44px]"
                    >
                      {BOARDS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1.5">
                      Class / Year
                    </span>
                    <select
                      value={profile.classYear}
                      onChange={(e) => setProfile((p) => ({ ...p, classYear: e.target.value as ClassOption }))}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-medium text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)] min-h-[44px]"
                    >
                      {CLASSES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1.5">
                      Stream / Course
                    </span>
                    <select
                      value={profile.stream}
                      onChange={(e) => setProfile((p) => ({ ...p, stream: e.target.value as StreamOption }))}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-medium text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)] min-h-[44px]"
                    >
                      {STREAMS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1.5">
                      Medium
                    </span>
                    <select
                      value={profile.medium}
                      onChange={(e) => setProfile((p) => ({ ...p, medium: e.target.value as MediumOption }))}
                      className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-medium text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)] min-h-[44px]"
                    >
                      {MEDIUMS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        Auto-Suggested Subjects ({activeSubjects.length} selected)
                      </span>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Tap to keep only your exact subjects across Planner, Mocks, PYQs & Attendance
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={resetCourseSubjects}
                      className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer shrink-0"
                    >
                      Reset
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {availableSubjects.map((subj) => {
                      const isSelected = activeSubjects.some(
                        (s) => s.toLowerCase() === subj.toLowerCase()
                      );
                      return (
                        <button
                          key={subj}
                          type="button"
                          onClick={() => toggleCourseSubject(subj)}
                          aria-pressed={isSelected}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {isSelected ? (
                            <Check className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                          ) : (
                            <Plus className="w-3.5 h-3.5 shrink-0 opacity-70" />
                          )}
                          <span>{subj}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={customSubjectInput}
                      onChange={(e) => setCustomSubjectInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomSubject();
                        }
                      }}
                      placeholder="+ Add Custom Subject (e.g. Sanskrit, French, Costing)..."
                      className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomSubject}
                      className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>

                  <div className="pt-1 text-[11px] font-mono-nums text-[var(--text-muted)]">
                    AI Quota: <strong className="text-[var(--accent)]">{quota.remaining}/{quota.limit}</strong> fresh today
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDisplayModalOpen(false);
                        setCloudModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer min-h-[40px]"
                    >
                      <Cloud className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>{user ? `Synced (${user.email?.split('@')[0]})` : copy.cloudSync}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDisplayModalOpen(false);
                        setFeedbackModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]/60 cursor-pointer min-h-[40px]"
                    >
                      <MessageSquareHeart className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>{copy.feedback.buttonLabel}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDisplayModalOpen(false)}
                    className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer min-h-[40px]"
                  >
                    Sorted!
                  </button>
                </div>
              </div>
            )}

            {/* Tab 2: Display & Eye Care */}
            {settingsTab === 'display' && (
              <div className="mt-5 space-y-6">
                {/* 8 Built-in Study Themes */}
                <div>
                  <p className="text-xs font-semibold text-[var(--text-muted)] mb-2.5">Study Theme (8 Built-In)</p>
                  <div className="grid grid-cols-2 gap-2">
                    {THEMES.map((th) => {
                      const active = prefs.theme === th.id;
                      return (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => setPrefs((p) => ({ ...p, theme: th.id }))}
                          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer min-h-[44px] ${
                            active
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                          }`}
                        >
                          <span
                            className="w-5 h-5 rounded-lg border border-black/20 shrink-0 flex items-center justify-center"
                            style={{ backgroundColor: th.bg }}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: th.accent }}
                            />
                          </span>
                          <span className="truncate">{th.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Accent Color Picker */}
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[var(--text-primary)]">Custom Accent Color</p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Customize buttons, progress bars & highlights
                      </p>
                    </div>
                    {prefs.customAccent && (
                      <button
                        type="button"
                        onClick={() => setPrefs((p) => ({ ...p, customAccent: null }))}
                        className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer shrink-0"
                      >
                        Reset default
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {ACCENT_PRESETS.map((preset) => {
                      const selected = prefs.customAccent?.toLowerCase() === preset.hex.toLowerCase();
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          onClick={() => setPrefs((p) => ({ ...p, customAccent: preset.hex }))}
                          aria-label={`${preset.label} accent`}
                          title={preset.label}
                          className={`w-8 h-8 rounded-full border-2 transition-transform cursor-pointer ${
                            selected
                              ? 'border-[var(--text-primary)] scale-110'
                              : 'border-transparent hover:scale-105'
                          }`}
                          style={{ backgroundColor: preset.hex }}
                        />
                      );
                    })}

                    <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] cursor-pointer hover:border-[var(--accent)]">
                      <input
                        type="color"
                        aria-label="Custom hex color picker"
                        value={prefs.customAccent || THEMES.find((t) => t.id === prefs.theme)?.accent || '#FACC15'}
                        onChange={(e) => setPrefs((p) => ({ ...p, customAccent: e.target.value }))}
                        className="w-5 h-5 rounded cursor-pointer bg-transparent border-0 p-0"
                      />
                      <span className="font-mono-nums text-[11px]">
                        {(prefs.customAccent || 'Auto').toUpperCase()}
                      </span>
                    </label>
                  </div>
                </div>

                {/* Eye Protection (Blue-Light Filter Toggle + Intensity Slider) */}
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <Eye className="w-5 h-5 text-[var(--accent)] shrink-0" />
                      <div>
                        <div className="text-sm font-semibold text-[var(--text-primary)]">Eye Protection Filter</div>
                        <div className="text-xs text-[var(--text-muted)]">Warm amber tint for strain-free late-night reading</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={prefs.blueLightFilter}
                      onClick={() => setPrefs((p) => ({ ...p, blueLightFilter: !p.blueLightFilter }))}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[40px] ${
                        prefs.blueLightFilter
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {prefs.blueLightFilter ? 'On' : 'Off'}
                    </button>
                  </div>

                  <div className="flex items-center gap-3 pt-1">
                    <span className="text-[11px] font-medium text-[var(--text-muted)] shrink-0">Warmth</span>
                    <input
                      type="range"
                      min={15}
                      max={100}
                      step={5}
                      aria-label="Eye protection filter warmth"
                      value={prefs.blueLightIntensity}
                      onChange={(e) =>
                        setPrefs((p) => ({
                          ...p,
                          blueLightFilter: true,
                          blueLightIntensity: Number(e.target.value),
                        }))
                      }
                      className="flex-1 accent-[var(--accent)] cursor-pointer"
                    />
                    <span className="text-xs font-mono-nums text-[var(--text-secondary)] w-9 text-right">
                      {prefs.blueLightIntensity}%
                    </span>
                  </div>
                </div>

                {/* Smart Font Sizing */}
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <p className="text-xs font-semibold text-[var(--text-muted)]">Font Size</p>
                    <span className="text-xs font-mono-nums text-[var(--text-secondary)]">
                      {FONT_SCALES.find((f) => f.id === prefs.fontScale)?.px}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {FONT_SCALES.map((fs) => (
                      <button
                        key={fs.id}
                        type="button"
                        onClick={() => setPrefs((p) => ({ ...p, fontScale: fs.id }))}
                        className={`rounded-xl border px-2 py-2.5 text-xs font-semibold transition-colors cursor-pointer min-h-[44px] ${
                          prefs.fontScale === fs.id
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                        }`}
                      >
                        {fs.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Funny Daily Study Reminders */}
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <BellRing className="w-5 h-5 text-[var(--accent)] shrink-0" />
                      <div>
                        <div className="text-sm font-semibold text-[var(--text-primary)]">
                          {copy.reminders.title}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {copy.reminders.subtitle}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={prefs.funnyReminders}
                      onClick={() => void toggleFunnyReminders()}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[40px] ${
                        prefs.funnyReminders
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {prefs.funnyReminders ? copy.on : copy.off}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {notificationPermission === 'denied'
                        ? copy.reminders.blockedStatus
                        : notificationPermission === 'unsupported'
                          ? copy.reminders.unsupportedStatus
                          : prefs.funnyReminders
                            ? `${copy.reminders.activeStatus} · ${getTodayNudgeCount()}/2 today`
                            : 'Off right now'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void sendTestFunnyNotification()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>{copy.reminders.testBtn}</span>
                    </button>
                  </div>
                </div>

                {/* UI Language Toggle */}
                <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3.5">
                  <div>
                    <div className="text-sm font-semibold text-[var(--text-primary)]">Bestie Vibe Language</div>
                    <div className="text-xs text-[var(--text-muted)]">Switch NightOwl between English and Hinglish</div>
                  </div>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                    {(['en', 'hinglish'] as const).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setPrefs((p) => ({ ...p, uiLanguage: lang }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          prefs.uiLanguage === lang
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {lang === 'en' ? 'English' : 'Hinglish'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Feedback + Cloud Sync + PWA Install */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[var(--border-hairline)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDisplayModalOpen(false);
                        setFeedbackModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]/60 cursor-pointer min-h-[40px]"
                    >
                      <MessageSquareHeart className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>{copy.feedback.buttonLabel}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDisplayModalOpen(false);
                        setCloudModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer min-h-[40px]"
                    >
                      <Cloud className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>{user ? `Synced (${user.email?.split('@')[0]})` : copy.cloudSync}</span>
                    </button>
                  </div>
                  <PWAInstallButton />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Optional Cloud Sync Modal */}
      {cloudModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="NightOwl Cloud Sync"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setCloudModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-2">
                <Cloud className="w-5 h-5 text-[var(--accent)]" />
                <h2 className="text-lg font-bold text-[var(--text-primary)]">NightOwl Cloud Sync</h2>
              </div>
              <button
                type="button"
                onClick={() => setCloudModalOpen(false)}
                aria-label="Close modal"
                className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-[var(--text-secondary)]">
              <p>
                NightOwl is <strong>100% free and guest-first</strong>. Your exam plans, Mistake Vault, flashcard decks, Pomodoro streaks, and attendance are saved locally on this device with zero login required.
              </p>
              <p>
                Want to back up and sync across your phone and laptop? Sign in optionally with Google via Supabase—no subscriptions or payment cards ever.
              </p>

              {cloudMessage && (
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-secondary)]">
                  {cloudMessage}
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center gap-3">
                {user ? (
                  <>
                    <div className="text-xs text-[var(--status-ok)] font-medium">
                      Signed in as {user.email} · Auto-sync active
                    </div>
                    <button
                      type="button"
                      onClick={() => void signOutUser()}
                      className="rounded-xl border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleGoogleSync}
                    className="w-full rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
                  >
                    {isSupabaseConfigured ? 'Continue with Google Backup' : 'Preview Mode (Local Storage Active)'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <FeedbackModal />
    </>
  );
};
