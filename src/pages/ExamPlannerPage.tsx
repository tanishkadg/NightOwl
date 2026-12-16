import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import html2canvas from 'html2canvas';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarClock,
  CheckSquare,
  Download,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { generateSyllabusAi } from '../lib/geminiClient';
import { t } from '../lib/i18n';
import { buildStudyCacheKey, readStudyCache, writeStudyCache } from '../lib/storage';
import { usePageSeo } from '../lib/seo';
import type {
  ChapterDifficulty,
  ExamPlan,
  StudyTask,
  SyllabusChapter,
} from '../types/nightowl';
import { OwlMascot } from '../components/OwlMascot';
import { AdSlot } from '../components/AdSlot';
import { SeoFaq } from '../components/SeoFaq';

const EXAM_FAQS = [
  {
    question: 'How does NightOwl auto-import my board syllabus without typing?',
    answer:
      'Select your Board/State, Class/Year, Stream, and Medium in the Study Profile bar, then enter or pick a subject. NightOwl checks the shared syllabus cache first (instant and zero quota) and uses Gemini as a fallback to fetch official chapters.',
  },
  {
    question: 'How are study hours distributed between Weak, Medium, and Strong chapters?',
    answer:
      'The scheduler assigns 2x time weightage to Weak chapters, 1.5x to Medium chapters, and 1x to Strong chapters, while reserving the final 2–3 days before your exam strictly for full-syllabus revision.',
  },
  {
    question: 'What happens if I miss a few daily study tasks?',
    answer:
      'Click "Reschedule Missed Tasks" to automatically redistribute all uncompleted past tasks across upcoming study days up to your revision window—no manual re-planning required.',
  },
];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toDateStr(dt);
}

function diffDays(fromStr: string, toStr: string): number {
  const [y1, m1, d1] = fromStr.split('-').map(Number);
  const [y2, m2, d2] = toStr.split('-').map(Number);
  const a = new Date(y1, m1 - 1, d1).getTime();
  const b = new Date(y2, m2 - 1, d2).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export const ExamPlannerPage: React.FC = () => {
  usePageSeo({
    title: 'Smart Exam Timetable & Auto-Syllabus Tracker | NightOwl',
    description:
      'Auto-import CBSE, ICSE, State Board & College chapters, prioritize Weak/Medium/Strong topics with 2x time allocation, and export your study timetable as PNG or PDF.',
    faqs: EXAM_FAQS,
  });

  const {
    profile,
    prefs,
    examPlans,
    setExamPlans,
    setQuota,
    openSettings,
    activeSubjects,
    syllabusSyncTick,
  } = useStudy();
  const copy = t(prefs.uiLanguage);
  const pl = copy.planner;
  const today = toDateStr(new Date());
  const defaultExamDate = addDays(today, 18);

  const presets = activeSubjects;
  const [examName, setExamName] = useState('Final Survival Run');
  const [subject, setSubject] = useState(presets[0] || 'Physics');
  const [examDate, setExamDate] = useState(defaultExamDate);
  const [chapters, setChapters] = useState<SyllabusChapter[]>([]);
  const [customChapter, setCustomChapter] = useState('');
  const [loadingSyllabus, setLoadingSyllabus] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [cacheBadge, setCacheBadge] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activePlanId, setActivePlanId] = useState<string | null>(examPlans[0]?.id || null);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [exportingPng, setExportingPng] = useState(false);

  const exportRef = useRef<HTMLDivElement>(null);
  const lastAutoLoadedKeyRef = useRef<string>('');

  useEffect(() => {
    setSubject((prev) => (presets.includes(prev) ? prev : presets[0] || prev));
  }, [presets]);

  const activePlan = useMemo(
    () => examPlans.find((p) => p.id === activePlanId) || examPlans[0] || null,
    [examPlans, activePlanId]
  );

  const fetchSyllabus = useCallback(
    async (targetSubject?: string, forceRefresh = false) => {
      const subj = (targetSubject ?? subject).trim();
      if (!subj) return;

      const cacheKey = buildStudyCacheKey([
        profile.board,
        profile.classYear,
        profile.stream,
        profile.medium,
        subj,
      ]);
      lastAutoLoadedKeyRef.current = cacheKey;
      const localChapters = !forceRefresh
        ? readStudyCache<Array<{ title: string; weightageHint: string; estimatedHours: number }>>(
            'syllabus',
            cacheKey
          )
        : null;

      setError(null);
      if (localChapters && localChapters.length > 0) {
        setCacheBadge('Auto-loaded instantly from device offline cache (0 quota used)');
        setChapters(
          localChapters.map((ch, idx) => ({
            id: `ch-${Date.now()}-${idx}`,
            title: ch.title,
            weightageHint: ch.weightageHint,
            estimatedHours: Number(ch.estimatedHours) || 3,
            selected: true,
            difficulty: idx % 3 === 0 ? 'Weak' : idx % 2 === 0 ? 'Medium' : 'Strong',
          }))
        );
        return;
      }

      setLoadingSyllabus(true);
      setStatusMessage(pl.loadingMsg);
      setCacheBadge(null);
      try {
        const res = await generateSyllabusAi(
          {
            board: profile.board,
            classYear: profile.classYear,
            stream: profile.stream,
            medium: profile.medium,
            subject: subj,
            forceRefresh,
          },
          { onStatusChange: (msg) => setStatusMessage(msg) }
        );

        if (res.quota) setQuota(res.quota);
        writeStudyCache('syllabus', cacheKey, res.chapters);
        setCacheBadge(
          `Loaded all ${res.chapters.length} official chapters & saved offline`
        );
        setChapters(
          res.chapters.map((ch, idx) => ({
            id: `ch-${Date.now()}-${idx}`,
            title: ch.title,
            weightageHint: ch.weightageHint,
            estimatedHours: Number(ch.estimatedHours) || 3,
            selected: true,
            difficulty: idx % 3 === 0 ? 'Weak' : idx % 2 === 0 ? 'Medium' : 'Strong',
          }))
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load syllabus right now.');
      } finally {
        setLoadingSyllabus(false);
        setStatusMessage(null);
      }
    },
    [pl.loadingMsg, profile.board, profile.classYear, profile.medium, profile.stream, setQuota, subject]
  );

  // Auto-load official chapters automatically on mount & whenever Board/Class/Stream/Preset Subject/background sync changes
  useEffect(() => {
    const cleanSubj = subject.trim();
    if (!cleanSubj || !presets.includes(cleanSubj)) return;
    const key = buildStudyCacheKey([
      profile.board,
      profile.classYear,
      profile.stream,
      profile.medium,
      cleanSubj,
    ]);
    if (lastAutoLoadedKeyRef.current === key && syllabusSyncTick === 0) return;
    const cachedNow = readStudyCache<Array<{ title: string; weightageHint: string; estimatedHours: number }>>(
      'syllabus',
      key
    );
    if (lastAutoLoadedKeyRef.current === key && (!cachedNow || cachedNow.length === 0)) return;
    void fetchSyllabus(cleanSubj);
  }, [subject, presets, profile, fetchSyllabus, syllabusSyncTick]);

  const addCustomChapter = () => {
    const title = customChapter.trim();
    if (!title) return;
    setChapters((prev) => [
      ...prev,
      {
        id: `ch-custom-${Date.now()}`,
        title,
        weightageHint: 'Custom Chapter',
        estimatedHours: 3,
        selected: true,
        difficulty: 'Medium',
      },
    ]);
    setCustomChapter('');
  };

  const generateSchedule = () => {
    const selected = chapters.filter((c) => c.selected);
    if (selected.length === 0) {
      setError(pl.missedErr);
      return;
    }
    const totalDays = Math.max(2, diffDays(today, examDate));
    const revisionDays = totalDays >= 8 ? 3 : totalDays >= 4 ? 2 : 1;
    const studyDays = Math.max(1, totalDays - revisionDays);

    const weightMap: Record<ChapterDifficulty, number> = {
      Weak: 2.0,
      Medium: 1.5,
      Strong: 1.0,
    };

    const weightedUnits: Array<{ chapter: SyllabusChapter; mins: number }> = [];
    selected.forEach((ch) => {
      const weight = weightMap[ch.difficulty];
      const totalMins = Math.round((ch.estimatedHours || 2.5) * 45 * weight);
      // Split Weak/heavy chapters into focused sessions so they receive 2x sessions/time
      const sessionCount = ch.difficulty === 'Weak' ? 2 : ch.difficulty === 'Medium' && totalMins > 110 ? 2 : 1;
      const perSession = Math.max(30, Math.round(totalMins / sessionCount));
      for (let i = 0; i < sessionCount; i++) {
        weightedUnits.push({ chapter: ch, mins: perSession });
      }
    });

    const tasks: StudyTask[] = [];
    weightedUnits.forEach((unit, idx) => {
      const dayOffset = Math.floor((idx / weightedUnits.length) * studyDays);
      tasks.push({
        id: `task-${Date.now()}-${idx}`,
        date: addDays(today, Math.min(dayOffset, studyDays - 1)),
        subject: subject.trim() || 'Subject',
        chapterTitle:
          unit.chapter.difficulty === 'Weak' &&
          weightedUnits.filter((u) => u.chapter.id === unit.chapter.id).length > 1
            ? `${unit.chapter.title} (Deep Practice)`
            : unit.chapter.title,
        difficulty: unit.chapter.difficulty,
        durationMins: unit.mins,
        isRevision: false,
        completed: false,
      });
    });

    // Reserve final 2-3 days for full-syllabus revision
    for (let r = 0; r < revisionDays; r++) {
      const revDate = addDays(today, studyDays + r);
      tasks.push({
        id: `rev-${Date.now()}-${r}`,
        date: revDate,
        subject: subject.trim() || 'Subject',
        chapterTitle:
          r === revisionDays - 1
            ? 'Final Formula Sheet & Full Mock Revision'
            : `Full Syllabus Revision Pass ${r + 1} (Focus on Weak Tags)`,
        difficulty: 'Medium',
        durationMins: 120,
        isRevision: true,
        completed: false,
      });
    }

    const newPlan: ExamPlan = {
      id: `plan-${Date.now()}`,
      examName: examName.trim() || `${subject} Exam`,
      subject: subject.trim() || 'Subject',
      examDate,
      chapters: selected,
      tasks,
      createdAt: new Date().toISOString(),
    };

    setExamPlans((prev) => [newPlan, ...prev]);
    setActivePlanId(newPlan.id);
    setError(null);
  };

  const toggleTask = (taskId: string) => {
    if (!activePlan) return;
    setExamPlans((prev) =>
      prev.map((p) =>
        p.id !== activePlan.id
          ? p
          : {
              ...p,
              tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, completed: !t.completed } : t)),
            }
      )
    );
  };

  const rescheduleMissedTasks = () => {
    if (!activePlan) return;
    const overdue = activePlan.tasks.filter((t) => !t.completed && t.date < today);
    if (overdue.length === 0) return;

    const remainingDays = Math.max(1, diffDays(today, activePlan.examDate));
    let cursor = 0;
    setExamPlans((prev) =>
      prev.map((p) =>
        p.id !== activePlan.id
          ? p
          : {
              ...p,
              tasks: p.tasks.map((t) => {
                if (!t.completed && t.date < today) {
                  const nextDate = addDays(today, cursor % Math.max(1, remainingDays - 1));
                  cursor += 1;
                  return { ...t, date: nextDate };
                }
                return t;
              }),
            }
      )
    );
  };

  const moveTask = (taskId: string, direction: -1 | 1) => {
    if (!activePlan) return;
    setExamPlans((prev) =>
      prev.map((p) => {
        if (p.id !== activePlan.id) return p;
        const idx = p.tasks.findIndex((t) => t.id === taskId);
        const target = idx + direction;
        if (idx < 0 || target < 0 || target >= p.tasks.length) return p;
        const copy = [...p.tasks];
        const [item] = copy.splice(idx, 1);
        copy.splice(target, 0, item);
        return { ...p, tasks: copy };
      })
    );
  };

  const handleDropTask = (targetTaskId: string) => {
    if (!activePlan || !dragTaskId || dragTaskId === targetTaskId) return;
    setExamPlans((prev) =>
      prev.map((p) => {
        if (p.id !== activePlan.id) return p;
        const fromIdx = p.tasks.findIndex((t) => t.id === dragTaskId);
        const toIdx = p.tasks.findIndex((t) => t.id === targetTaskId);
        if (fromIdx < 0 || toIdx < 0) return p;
        const copy = [...p.tasks];
        const [moved] = copy.splice(fromIdx, 1);
        // Adopt target date when dragged onto a task on another day
        moved.date = copy[toIdx >= fromIdx ? Math.max(0, toIdx - 1) : toIdx]?.date || moved.date;
        copy.splice(toIdx, 0, moved);
        return { ...p, tasks: copy };
      })
    );
    setDragTaskId(null);
  };

  const deletePlan = (planId: string) => {
    setExamPlans((prev) => prev.filter((p) => p.id !== planId));
    if (activePlanId === planId) setActivePlanId(null);
  };

  const exportAsPng = async () => {
    if (!exportRef.current) return;
    setExportingPng(true);
    try {
      const canvas = await html2canvas(exportRef.current, {
        scale: 2,
        backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--bg-canvas').trim() || '#0B1120',
      });
      const link = document.createElement('a');
      link.download = `${(activePlan?.subject || 'nightowl-timetable').toLowerCase().replace(/\s+/g, '-')}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setExportingPng(false);
    }
  };

  const groupedTasks = useMemo(() => {
    if (!activePlan) return [];
    const map = new Map<string, StudyTask[]>();
    [...activePlan.tasks]
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((task) => {
        const list = map.get(task.date) || [];
        list.push(task);
        map.set(task.date, list);
      });
    return Array.from(map.entries());
  }, [activePlan]);

  const overallStats = useMemo(() => {
    const allTasks = examPlans.flatMap((p) => p.tasks);
    const done = allTasks.filter((t) => t.completed).length;
    const pct = allTasks.length > 0 ? Math.round((done / allTasks.length) * 100) : 0;
    return { total: allTasks.length, done, pct };
  }, [examPlans]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="no-print mb-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
          {pl.title}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-3xl">
          {pl.subtitle}
        </p>
      </div>

      {/* Overall + Exam Countdown Strip */}
      {examPlans.length > 0 && (
        <div className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="text-xs text-[var(--text-muted)]">Overall Grind Progress</div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-bold font-mono-nums text-[var(--text-primary)]">
                {overallStats.pct}%
              </span>
              <span className="text-xs font-mono-nums text-[var(--text-muted)]">
                {overallStats.done}/{overallStats.total} tasks
              </span>
            </div>
            <div className="mt-2.5 h-2 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all"
                style={{ width: `${overallStats.pct}%` }}
              />
            </div>
          </div>

          {examPlans.slice(0, 3).map((plan) => {
            const left = Math.max(0, diffDays(today, plan.examDate));
            const done = plan.tasks.filter((t) => t.completed).length;
            const pct = plan.tasks.length ? Math.round((done / plan.tasks.length) * 100) : 0;
            const isSelected = activePlan?.id === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => setActivePlanId(plan.id)}
                className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {plan.subject}
                  </span>
                  <span className="text-xs font-mono-nums text-[var(--accent)] shrink-0">
                    {left} {pl.daysLeft}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-[var(--text-muted)] truncate">
                  {plan.examName} · {plan.examDate}
                </div>
                <div className="mt-2.5 h-1.5 rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                  <div className="h-full bg-[var(--status-ok)]" style={{ width: `${pct}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Syllabus Builder */}
        <section className="no-print lg:col-span-5 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">{pl.cardTitle}</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {pl.suggestedPrefix} {profile.classYear} {profile.stream} ({profile.board})
              </p>
            </div>
            <button
              type="button"
              onClick={() => openSettings('profile')}
              className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer shrink-0"
            >
              {pl.changeCourse}
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setSubject(p);
                    void fetchSyllabus(p);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    subject === p
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <select
              aria-label="Quick-select course subject"
              value={presets.includes(subject) ? subject : ''}
              onChange={(e) => {
                if (e.target.value) {
                  setSubject(e.target.value);
                  void fetchSyllabus(e.target.value);
                }
              }}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] focus:outline-2 focus:outline-[var(--accent)]"
            >
              <option value="" disabled>
                {pl.dropdownPlaceholder}
              </option>
              {presets.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">{pl.examNameLabel}</span>
              <input
                type="text"
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                placeholder="e.g. Pre-Board 1"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">{pl.examDateLabel}</span>
              <input
                type="date"
                min={addDays(today, 1)}
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] font-mono-nums focus:outline-2 focus:outline-[var(--accent)]"
              />
            </label>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={pl.subjectPlaceholder}
              className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
            />
            <button
              type="button"
              onClick={() => void fetchSyllabus()}
              disabled={loadingSyllabus}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[44px]"
            >
              {loadingSyllabus ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarClock className="w-4 h-4" />}
              <span>{pl.fetchBtn}</span>
            </button>
          </div>

          <Link
            to="/textbooks"
            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] transition-colors"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <BookOpen className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
              <span className="truncate">Need NCERT / eBalbharati PDF or Textbook Index Fix?</span>
            </span>
            <span className="text-[var(--accent)] shrink-0">Verify →</span>
          </Link>

          {statusMessage && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)] flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)] shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
          {cacheBadge && !statusMessage && (
            <p className="text-xs text-[var(--status-ok)] font-medium">{cacheBadge}</p>
          )}
          {error && !statusMessage && (
            <div className="rounded-xl border border-[var(--status-bad)]/40 bg-[var(--status-bad)]/10 px-3.5 py-2.5 text-xs text-[var(--status-bad)]">
              {error}
            </div>
          )}

          {/* Chapter checklist & Difficulty Tagger */}
          {chapters.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <span>{pl.difficultyHint}</span>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-nums">{chapters.filter((c) => c.selected).length}/{chapters.length} selected</span>
                  <button
                    type="button"
                    onClick={() => void fetchSyllabus(subject, true)}
                    disabled={loadingSyllabus}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] hover:border-[var(--accent)] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingSyllabus ? 'animate-spin' : ''}`} />
                    <span>{pl.refreshBtn}</span>
                  </button>
                </div>
              </div>
              <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                {chapters.map((ch, idx) => (
                  <div
                    key={ch.id}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setChapters((prev) =>
                          prev.map((c) => (c.id === ch.id ? { ...c, selected: !c.selected } : c))
                        )
                      }
                      className="flex items-start gap-2.5 text-left cursor-pointer flex-1 min-w-0"
                    >
                      {ch.selected ? (
                        <CheckSquare className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-[var(--text-muted)] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          <span className="font-mono-nums text-[var(--accent)] mr-1.5">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          {ch.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {ch.weightageHint} · ~{ch.estimatedHours}h
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {(['Weak', 'Medium', 'Strong'] as ChapterDifficulty[]).map((diff) => (
                        <button
                          key={diff}
                          type="button"
                          onClick={() =>
                            setChapters((prev) =>
                              prev.map((c) => (c.id === ch.id ? { ...c, difficulty: diff } : c))
                            )
                          }
                          className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                            ch.difficulty === diff
                              ? diff === 'Weak'
                                ? 'bg-[var(--status-bad)]/20 text-[var(--status-bad)]'
                                : diff === 'Medium'
                                  ? 'bg-[var(--status-warn)]/20 text-[var(--status-warn)]'
                                  : 'bg-[var(--status-ok)]/20 text-[var(--status-ok)]'
                              : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
                          }`}
                        >
                          {diff}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Add custom chapter */}
          <div className="flex gap-2">
            <input
              type="text"
              value={customChapter}
              onChange={(e) => setCustomChapter(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addCustomChapter()}
              placeholder={pl.customChapterPlaceholder}
              className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
            />
            <button
              type="button"
              onClick={addCustomChapter}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {pl.addBtn}
            </button>
          </div>

          <button
            type="button"
            onClick={generateSchedule}
            className="w-full rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer min-h-[44px]"
          >
            {pl.generateBtn}
          </button>
        </section>

        {/* Right Column: Generated Daily Timetable & Checklist */}
        <section className="lg:col-span-7 space-y-4">
          {!activePlan ? (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center flex flex-col items-center">
              <OwlMascot mood="calm" size={88} />
              <h2 className="mt-4 text-lg font-bold text-[var(--text-primary)]">{pl.emptyTitle}</h2>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-md">
                {pl.emptyDesc}
              </p>
            </div>
          ) : (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
              <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
                <div>
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">
                    {activePlan.subject} — {activePlan.examName}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] font-mono-nums">
                    D-Day: {activePlan.examDate} · {Math.max(0, diffDays(today, activePlan.examDate))} {pl.daysLeft}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={rescheduleMissedTasks}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[var(--accent)]" />
                    {pl.rescheduleBtn}
                  </button>
                  <button
                    type="button"
                    onClick={exportAsPng}
                    disabled={exportingPng}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportingPng ? 'Saving...' : pl.pngBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {pl.pdfBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => deletePlan(activePlan.id)}
                    aria-label="Delete plan"
                    className="p-2 rounded-xl border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--status-bad)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Printable / PNG Export Region */}
              <div ref={exportRef} className="mt-5 space-y-5 p-1">
                <div className="hidden print:block pb-3 border-b border-slate-300">
                  <h2 className="text-xl font-bold">
                    NightOwl Study Plan: {activePlan.subject} ({activePlan.examName})
                  </h2>
                  <p className="text-xs">
                    {profile.board} · {profile.classYear} · {profile.stream} · Target Exam Date: {activePlan.examDate}
                  </p>
                </div>

                {groupedTasks.map(([dateStr, dayTasks]) => {
                  const isPast = dateStr < today;
                  const isToday = dateStr === today;
                  return (
                    <div key={dateStr} className="print-card rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
                      <div className="flex items-center justify-between mb-3">
                        <div className="text-xs font-bold font-mono-nums text-[var(--text-primary)]">
                          {dateStr}
                          {isToday && <span className="ml-2 text-[var(--accent)]">· {pl.todayTag}</span>}
                          {isPast && <span className="ml-2 text-[var(--status-warn)]">· {pl.pastDueTag}</span>}
                        </div>
                        <div className="text-[11px] font-mono-nums text-[var(--text-muted)]">
                          {dayTasks.reduce((sum, t) => sum + t.durationMins, 0)} mins total
                        </div>
                      </div>

                      <div className="space-y-2">
                        {dayTasks.map((task) => (
                          <div
                            key={task.id}
                            draggable
                            onDragStart={() => setDragTaskId(task.id)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => handleDropTask(task.id)}
                            className={`flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] px-3.5 py-2.5 transition-colors ${
                              task.completed
                                ? 'opacity-60 bg-[var(--bg-subtle)]'
                                : 'bg-[var(--bg-surface)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleTask(task.id)}
                              className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer"
                            >
                              {task.completed ? (
                                <CheckSquare className="w-4 h-4 text-[var(--status-ok)] shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div
                                  className={`text-xs sm:text-sm font-medium truncate ${
                                    task.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {task.chapterTitle}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  {task.isRevision ? 'Full Revision Reserve' : `${task.difficulty} Priority`} ·{' '}
                                  <span className="font-mono-nums">{task.durationMins} mins</span>
                                </div>
                              </div>
                            </button>

                            <div className="no-print flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => moveTask(task.id, -1)}
                                aria-label="Move task up"
                                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveTask(task.id, 1)}
                                aria-label="Move task down"
                                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="mt-8">
        <AdSlot slotLabel="Exam Planner Sponsor" />
      </div>
      <SeoFaq faqs={EXAM_FAQS} />
    </div>
  );
};
