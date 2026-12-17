import React, { useState } from 'react';
import { Check, GraduationCap, Plus, Sparkles } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { BOARDS, CLASSES, MEDIUMS, STREAMS } from '../lib/subjects';
import type {
  BoardOption,
  ClassOption,
  MediumOption,
  StreamOption,
} from '../types/nightowl';

export const WelcomeSetupCard: React.FC = () => {
  const {
    needsWelcomeSetup,
    completeWelcomeSetup,
    profile,
    setProfile,
    availableSubjects,
    activeSubjects,
    toggleCourseSubject,
    addCustomCourseSubject,
  } = useStudy();
  const [customSubject, setCustomSubject] = useState('');

  if (!needsWelcomeSetup) return null;

  const handleAddCustom = () => {
    const clean = customSubject.trim();
    if (!clean) return;
    addCustomCourseSubject(clean);
    setCustomSubject('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick NightOwl Setup"
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-7 shadow-2xl max-h-[92dvh] overflow-y-auto space-y-5">
        {/* Header */}
        <div className="flex items-start gap-3.5">
          <img
            src="/nightowl-emblem.png"
            alt="NightOwl mascot"
            className="w-11 h-11 rounded-2xl border border-[var(--border-hairline)] bg-[#0d162a] object-cover shrink-0"
          />
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
              <GraduationCap className="w-3.5 h-3.5" />
              <span>1-Step Study Setup</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[var(--text-primary)] tracking-tight">
              Welcome to NightOwl! Pick your course
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
              We&apos;ll tailor Exam Planner, Mock Tests, PYQs, and NightOwl Chat to your exact syllabus.
            </p>
          </div>
        </div>

        {/* Name (Optional) + Course Selectors */}
        <div className="space-y-3.5">
          <label className="block">
            <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
              Your Name / Nickname <span className="font-normal">(optional)</span>
            </span>
            <input
              type="text"
              maxLength={40}
              value={profile.studentName || ''}
              onChange={(e) => setProfile((p) => ({ ...p, studentName: e.target.value }))}
              placeholder="e.g. Tanishka, Aarav (or leave blank for Bro / Dost)"
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)] min-h-[44px]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                Board / University
              </span>
              <select
                value={profile.board}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, board: e.target.value as BoardOption }))
                }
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
              <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                Class / Year
              </span>
              <select
                value={profile.classYear}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, classYear: e.target.value as ClassOption }))
                }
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
              <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                Stream / Course
              </span>
              <select
                value={profile.stream}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, stream: e.target.value as StreamOption }))
                }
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
              <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1">
                Medium
              </span>
              <select
                value={profile.medium}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, medium: e.target.value as MediumOption }))
                }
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
        </div>

        {/* Subjects Picker */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text-primary)]">
              Your Subjects ({activeSubjects.length} selected)
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">Tap to toggle</span>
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
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer min-h-[36px] ${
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
              value={customSubject}
              onChange={(e) => setCustomSubject(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustom();
                }
              }}
              placeholder="+ Add another subject..."
              className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
            />
            <button
              type="button"
              onClick={handleAddCustom}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={completeWelcomeSetup}
            className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer py-2 px-1"
          >
            Skip for now
          </button>

          <button
            type="button"
            onClick={completeWelcomeSetup}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-6 py-3 text-sm font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer min-h-[44px]"
          >
            <Sparkles className="w-4 h-4" />
            <span>Start Studying</span>
          </button>
        </div>
      </div>
    </div>
  );
};
