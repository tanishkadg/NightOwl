import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Eye,
  FileDown,
  Loader2,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  evaluateTheoryAnswerAi,
  generateMockTestAi,
  generatePyqsAi,
} from '../lib/geminiClient';
import { t } from '../lib/i18n';
import { buildStudyCacheKey, readStudyCache, writeStudyCache } from '../lib/storage';
import { usePageSeo } from '../lib/seo';
import type {
  MockQuestion,
  PyqItem,
  TheoryEvaluationResult,
} from '../types/nightowl';
import { MathText } from '../components/MathText';
import { OwlMascot } from '../components/OwlMascot';
import { AdSlot } from '../components/AdSlot';
import { SeoFaq } from '../components/SeoFaq';
import { ReportMistakeButton } from '../components/ReportMistakeButton';

type ToolMode = 'mock' | 'pyqs' | 'vault';

const MOCK_FAQS = [
  {
    question: 'How does NightOwl evaluate typed 2M–5M theory answers?',
    answer:
      'Your written answer is checked against the board marking scheme for your selected class and board. NightOwl highlights matched points, exact keywords or formulas you missed, awards fair step marking, and shows the model answer.',
  },
  {
    question: 'Do math, physics, and chemistry equations render cleanly in PDF downloads?',
    answer:
      'Yes. All questions, options, and model answers use KaTeX LaTeX typesetting, and the Print/Download PYQ PDF stylesheet preserves crisp equations on white paper.',
  },
  {
    question: 'How does the Mistake Vault work?',
    answer:
      'Every wrong MCQ or theory answer where you miss key steps is saved locally in your Mistake Vault. During revision, you can compare your previous response with the right step and practice until mastered.',
  },
];

export const MockTestsPage: React.FC = () => {
  usePageSeo({
    title: 'Board Mock Tests, AI Theory Evaluator & PYQ Bank | NightOwl',
    description:
      'Practice mixed 1M MCQs and 2M–5M subjective board questions with AI step-marking feedback, high-frequency PYQ PDF sheets, and an automatic Mistake Vault.',
    faqs: MOCK_FAQS,
  });

  const {
    profile,
    prefs,
    setQuota,
    mistakeVault,
    logMistake,
    markMistakeMastered,
    openSettings,
    activeSubjects,
    syllabusSyncTick,
  } = useStudy();
  const mk = t(prefs.uiLanguage).mocks;
  const suggestedSubjects = activeSubjects;
  const [mode, setMode] = useState<ToolMode>('mock');
  const [subject, setSubject] = useState(suggestedSubjects[0] || 'Physics');
  const [chapterScope, setChapterScope] = useState('Full Syllabus');

  const cachedChapters = useMemo(() => {
    const cleanSubj = subject.trim();
    if (!cleanSubj) return [];
    const key = buildStudyCacheKey([
      profile.board,
      profile.classYear,
      profile.stream,
      profile.medium,
      cleanSubj,
    ]);
    return readStudyCache<Array<{ title: string }>>('syllabus', key) || [];
  }, [profile.board, profile.classYear, profile.stream, profile.medium, subject, syllabusSyncTick]);

  useEffect(() => {
    setSubject((prev) => (suggestedSubjects.includes(prev) ? prev : suggestedSubjects[0] || prev));
  }, [suggestedSubjects]);

  // Mode A state
  const [questions, setQuestions] = useState<MockQuestion[]>([]);
  const [loadingMock, setLoadingMock] = useState(false);
  const [loadingMoreMock, setLoadingMoreMock] = useState(false);
  const [mockBatch, setMockBatch] = useState(1);
  const [mockSourceNote, setMockSourceNote] = useState<string | null>(null);
  const [mcqSelected, setMcqSelected] = useState<Record<string, number>>({});
  const [theoryInputs, setTheoryInputs] = useState<Record<string, string>>({});
  const [theoryEvals, setTheoryEvals] = useState<Record<string, TheoryEvaluationResult>>({});
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  // Mode B state
  const [pyqs, setPyqs] = useState<PyqItem[]>([]);
  const [loadingPyqs, setLoadingPyqs] = useState(false);
  const [loadingMorePyqs, setLoadingMorePyqs] = useState(false);
  const [pyqBatch, setPyqBatch] = useState(1);
  const [pyqSourceNote, setPyqSourceNote] = useState<string | null>(null);

  // Mode C state
  const [vaultFilter, setVaultFilter] = useState<'active' | 'mastered'>('active');
  const [vaultRevealed, setVaultRevealed] = useState<Record<string, boolean>>({});

  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadMockTest = async () => {
    const cleanSubject = subject.trim();
    if (!cleanSubject) return;
    const cleanScope = chapterScope.trim() || 'Full Syllabus';
    const cacheKey = buildStudyCacheKey([
      profile.board,
      profile.classYear,
      profile.stream,
      profile.medium,
      cleanSubject,
      cleanScope,
    ]);

    setError(null);
    const localQuestions = readStudyCache<MockQuestion[]>('mock', cacheKey);
    if (localQuestions && localQuestions.length > 0) {
      setQuestions(localQuestions);
      setMockBatch(Math.max(1, Math.ceil(localQuestions.length / 5)));
      setMcqSelected({});
      setTheoryInputs({});
      setTheoryEvals({});
      setRevealedIds({});
      setMockSourceNote('Loaded instantly from device offline cache (0 AI quota used)');
      return;
    }

    setLoadingMock(true);
    setStatusMessage(mk.loadingPaper);
    setMockSourceNote(null);
    try {
      const res = await generateMockTestAi(
        {
          board: profile.board,
          classYear: profile.classYear,
          stream: profile.stream,
          medium: profile.medium,
          subject: cleanSubject,
          chapterScope: cleanScope,
          batch: 1,
        },
        { onStatusChange: (msg) => setStatusMessage(msg) }
      );
      if (res.quota) setQuota(res.quota);
      const list = res.questions || [];
      writeStudyCache('mock', cacheKey, list);
      setQuestions(list);
      setMockBatch(1);
      setMcqSelected({});
      setTheoryInputs({});
      setTheoryEvals({});
      setRevealedIds({});
      setMockSourceNote('Generated fresh board-pattern paper & saved offline');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load mock test.');
    } finally {
      setLoadingMock(false);
      setStatusMessage(null);
    }
  };

  const loadMoreMockQuestions = async () => {
    const cleanSubject = subject.trim();
    if (!cleanSubject) return;
    const cleanScope = chapterScope.trim() || 'Full Syllabus';
    const nextBatch = mockBatch + 1;
    const cacheKey = buildStudyCacheKey([
      profile.board,
      profile.classYear,
      profile.stream,
      profile.medium,
      cleanSubject,
      cleanScope,
    ]);

    setLoadingMoreMock(true);
    setStatusMessage(mk.loadingMore);
    setError(null);
    try {
      const res = await generateMockTestAi(
        {
          board: profile.board,
          classYear: profile.classYear,
          stream: profile.stream,
          medium: profile.medium,
          subject: cleanSubject,
          chapterScope: cleanScope,
          batch: nextBatch,
          excludeTopics: questions.map((q) => q.question.slice(0, 70)),
        },
        { onStatusChange: (msg) => setStatusMessage(msg) }
      );
      if (res.quota) setQuota(res.quota);
      const extra = (res.questions || []).map((q, i) => ({
        ...q,
        id: `${q.id || 'q'}_b${nextBatch}_${i}`,
      }));
      const merged = [...questions, ...extra];
      setQuestions(merged);
      setMockBatch(nextBatch);
      writeStudyCache('mock', cacheKey, merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load more questions.');
    } finally {
      setLoadingMoreMock(false);
      setStatusMessage(null);
    }
  };

  const loadPyqs = async () => {
    const cleanSubject = subject.trim();
    if (!cleanSubject) return;
    const cleanScope = chapterScope.trim() || 'Full Syllabus';
    const cacheKey = buildStudyCacheKey([
      profile.board,
      profile.classYear,
      profile.stream,
      profile.medium,
      cleanSubject,
      cleanScope,
    ]);

    setError(null);
    const localPyqs = readStudyCache<PyqItem[]>('pyq', cacheKey);
    if (localPyqs && localPyqs.length > 0) {
      setPyqs(localPyqs);
      setPyqBatch(Math.max(1, Math.ceil(localPyqs.length / 5)));
      setPyqSourceNote('Loaded instantly from device offline cache (0 AI quota used)');
      return;
    }

    setLoadingPyqs(true);
    setStatusMessage(mk.loadingPaper);
    setPyqSourceNote(null);
    try {
      const res = await generatePyqsAi(
        {
          board: profile.board,
          classYear: profile.classYear,
          stream: profile.stream,
          medium: profile.medium,
          subject: cleanSubject,
          chapterScope: cleanScope,
          batch: 1,
        },
        { onStatusChange: (msg) => setStatusMessage(msg) }
      );
      if (res.quota) setQuota(res.quota);
      const list = res.pyqs || [];
      writeStudyCache('pyq', cacheKey, list);
      setPyqs(list);
      setPyqBatch(1);
      setPyqSourceNote('Curated high-frequency PYQs & saved offline');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load PYQs.');
    } finally {
      setLoadingPyqs(false);
      setStatusMessage(null);
    }
  };

  const loadMorePyqs = async () => {
    const cleanSubject = subject.trim();
    if (!cleanSubject) return;
    const cleanScope = chapterScope.trim() || 'Full Syllabus';
    const nextBatch = pyqBatch + 1;
    const cacheKey = buildStudyCacheKey([
      profile.board,
      profile.classYear,
      profile.stream,
      profile.medium,
      cleanSubject,
      cleanScope,
    ]);

    setLoadingMorePyqs(true);
    setStatusMessage(mk.loadingMore);
    setError(null);
    try {
      const res = await generatePyqsAi(
        {
          board: profile.board,
          classYear: profile.classYear,
          stream: profile.stream,
          medium: profile.medium,
          subject: cleanSubject,
          chapterScope: cleanScope,
          batch: nextBatch,
          excludeTopics: pyqs.map((p) => p.question.slice(0, 70)),
        },
        { onStatusChange: (msg) => setStatusMessage(msg) }
      );
      if (res.quota) setQuota(res.quota);
      const extra = (res.pyqs || []).map((p, i) => ({
        ...p,
        id: `${p.id || 'pyq'}_b${nextBatch}_${i}`,
      }));
      const merged = [...pyqs, ...extra];
      setPyqs(merged);
      setPyqBatch(nextBatch);
      writeStudyCache('pyq', cacheKey, merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load more PYQs.');
    } finally {
      setLoadingMorePyqs(false);
      setStatusMessage(null);
    }
  };

  const handleSelectMcq = (q: MockQuestion, optIdx: number) => {
    if (mcqSelected[q.id] !== undefined) return;
    setMcqSelected((prev) => ({ ...prev, [q.id]: optIdx }));
    if (optIdx !== q.correctOptionIndex) {
      const chosenText = q.options?.[optIdx] || `Option ${optIdx + 1}`;
      const rightText =
        q.correctOptionIndex !== undefined && q.options?.[q.correctOptionIndex]
          ? q.options[q.correctOptionIndex]
          : q.modelAnswer;
      logMistake({
        id: `mistake-${q.question.slice(0, 40)}`,
        subject: subject.trim(),
        chapter: q.chapter,
        type: 'mcq',
        marks: q.marks,
        question: q.question,
        options: q.options,
        correctOptionIndex: q.correctOptionIndex,
        previousAnswer: chosenText,
        correctStepOrAnswer: `${rightText}\n\n${q.explanation}`,
      });
    }
  };

  const handleEvaluateTheory = async (q: MockQuestion) => {
    const answer = (theoryInputs[q.id] || '').trim();
    if (answer.length < 5) {
      setError('Please type at least a few words before checking your answer.');
      return;
    }
    setEvaluatingId(q.id);
    setStatusMessage(mk.loadingPaper);
    setError(null);
    try {
      const res = await evaluateTheoryAnswerAi(
        {
          board: profile.board,
          classYear: profile.classYear,
          subject: subject.trim(),
          question: q.question,
          maxMarks: q.marks,
          markingPoints: q.markingPoints || [],
          modelAnswer: q.modelAnswer,
          studentAnswer: answer,
        },
        { onStatusChange: (msg) => setStatusMessage(msg) }
      );
      if (res.quota) setQuota(res.quota);
      setTheoryEvals((prev) => ({ ...prev, [q.id]: res.evaluation }));

      if (!res.evaluation.isMastered) {
        logMistake({
          id: `mistake-${q.question.slice(0, 40)}`,
          subject: subject.trim(),
          chapter: q.chapter,
          type: 'theory',
          marks: q.marks,
          question: q.question,
          previousAnswer: answer,
          correctStepOrAnswer: res.evaluation.improvedModelAnswer || q.modelAnswer,
          missedPoints: res.evaluation.missedPoints,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setEvaluatingId(null);
      setStatusMessage(null);
    }
  };

  const previousMistakeLookup = (questionText: string) =>
    mistakeVault.find((m) => m.question === questionText && !m.mastered);

  const mcqItems = questions.filter((q) => q.type === 'mcq');
  const mcqCorrectCount = mcqItems.filter((q) => mcqSelected[q.id] === q.correctOptionIndex).length;
  const mcqAnsweredCount = mcqItems.filter((q) => mcqSelected[q.id] !== undefined).length;

  const filteredVault = mistakeVault.filter((m) =>
    vaultFilter === 'active' ? !m.mastered : m.mastered
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="no-print mb-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
          {mk.title}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-3xl">
          {mk.subtitle}
        </p>
      </div>

      {/* Filter & Mode Switcher */}
      <div className="no-print rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 mb-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2 p-1 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setMode('mock')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'mock'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {mk.tabs.mock}
          </button>
          <button
            type="button"
            onClick={() => setMode('pyqs')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'pyqs'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {mk.tabs.pyqs}
          </button>
          <button
            type="button"
            onClick={() => setMode('vault')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'vault'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {mk.tabs.vault} ({mistakeVault.filter((m) => !m.mastered).length})
          </button>
        </div>

        {mode !== 'vault' && (
          <div className="space-y-3.5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Subjects for {profile.classYear} {profile.stream} ({profile.board})
                </span>
                <button
                  type="button"
                  onClick={() => openSettings('profile')}
                  className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  {mk.changeCourse}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {suggestedSubjects.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSubject(s)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      subject === s
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <label className="sm:col-span-4 block">
                <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  {mk.subjectLabel}
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Physics, Mathematics, Accountancy"
                    list="nightowl-subject-suggestions"
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
                  />
                  <datalist id="nightowl-subject-suggestions">
                    {suggestedSubjects.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
              </label>

              <label className="sm:col-span-5 block">
                <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  {mk.scopeLabel}
                </span>
                <input
                  type="text"
                  value={chapterScope}
                  onChange={(e) => setChapterScope(e.target.value)}
                  list="nightowl-chapter-scope"
                  placeholder="Full Syllabus or specific chapter name"
                  className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
                />
                <datalist id="nightowl-chapter-scope">
                  <option value="Full Syllabus" />
                  {cachedChapters.map((ch, idx) => (
                    <option key={`${ch.title}-${idx}`} value={ch.title} />
                  ))}
                </datalist>
              </label>

              <div className="sm:col-span-3">
                {mode === 'mock' ? (
                  <button
                    type="button"
                    onClick={loadMockTest}
                    disabled={loadingMock}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer min-h-[44px]"
                  >
                    {loadingMock ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>{mk.loadMockBtn}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={loadPyqs}
                    disabled={loadingPyqs}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer min-h-[44px]"
                  >
                    {loadingPyqs ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookOpenCheck className="w-4 h-4" />}
                    <span>{mk.loadPyqsBtn}</span>
                  </button>
                )}
              </div>
            </div>

            {cachedChapters.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  Cached Textbook Chapters for {subject} ({cachedChapters.length} loaded):
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  <button
                    type="button"
                    onClick={() => setChapterScope('Full Syllabus')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      chapterScope === 'Full Syllabus'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                    }`}
                  >
                    Full Syllabus
                  </button>
                  {cachedChapters.map((ch, idx) => (
                    <button
                      key={`${ch.title}-${idx}`}
                      type="button"
                      onClick={() => setChapterScope(ch.title)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        chapterScope === ch.title
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}. {ch.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {statusMessage && (
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)] flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)] shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {error && !statusMessage && (
          <div className="rounded-xl border border-[var(--status-bad)]/40 bg-[var(--status-bad)]/10 px-3.5 py-2.5 text-xs text-[var(--status-bad)]">
            {error}
          </div>
        )}
      </div>

      {/* MODE A: MIXED MOCK TEST */}
      {mode === 'mock' && (
        <div className="space-y-5">
          {questions.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center flex flex-col items-center">
              <OwlMascot mood="thinking" size={84} />
              <h2 className="mt-4 text-lg font-bold text-[var(--text-primary)]">{mk.emptyMockTitle}</h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-md">
                {mk.emptyMockDesc}
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
                <span>{mockSourceNote}</span>
                {mcqItems.length > 0 && (
                  <span className="font-mono-nums font-semibold text-[var(--text-primary)]">
                    MCQ Score: {mcqCorrectCount}/{mcqItems.length} ({mcqAnsweredCount} answered)
                  </span>
                )}
              </div>

              {questions.map((q, idx) => {
                const priorMistake = previousMistakeLookup(q.question);
                const selectedIdx = mcqSelected[q.id];
                const evalRes = theoryEvals[q.id];
                const isRevealed = revealedIds[q.id];

                return (
                  <article
                    key={q.id}
                    className="print-card rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                      <span>
                        Question {idx + 1} · {q.chapter} · {q.type === 'mcq' ? 'Objective MCQ' : 'Subjective Theory'}
                      </span>
                      <span className="font-mono-nums font-bold text-[var(--accent)]">
                        {q.marks} {q.marks === 1 ? 'Mark' : 'Marks'}
                      </span>
                    </div>

                    {priorMistake && (
                      <div className="rounded-xl border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[var(--status-warn)]">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          {mk.priorMistakeWarn}
                        </div>
                      </div>
                    )}

                    <div className="text-base font-medium text-[var(--text-primary)]">
                      <MathText text={q.question} />
                    </div>

                    {q.type === 'mcq' && q.options ? (
                      <div className="space-y-2.5">
                        {q.options.map((opt, oIdx) => {
                          const answered = selectedIdx !== undefined;
                          const isChosen = selectedIdx === oIdx;
                          const isCorrect = q.correctOptionIndex === oIdx;
                          let style =
                            'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]';
                          if (answered) {
                            if (isCorrect) {
                              style = 'border-[var(--status-ok)] bg-[var(--status-ok)]/15 text-[var(--text-primary)]';
                            } else if (isChosen) {
                              style = 'border-[var(--status-bad)] bg-[var(--status-bad)]/15 text-[var(--text-primary)]';
                            }
                          }
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              disabled={answered}
                              onClick={() => handleSelectMcq(q, oIdx)}
                              className={`w-full text-left rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:cursor-default ${style}`}
                            >
                              <div className="flex items-start gap-3">
                                <span className="font-mono-nums font-bold text-xs text-[var(--text-muted)] mt-0.5">
                                  {String.fromCharCode(65 + oIdx)}.
                                </span>
                                <MathText text={opt} />
                              </div>
                              {answered && isCorrect && (
                                <CheckCircle2 className="w-4 h-4 text-[var(--status-ok)] shrink-0" />
                              )}
                              {answered && isChosen && !isCorrect && (
                                <XCircle className="w-4 h-4 text-[var(--status-bad)] shrink-0" />
                              )}
                            </button>
                          );
                        })}

                        {selectedIdx !== undefined && (
                          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-sm text-[var(--text-secondary)] space-y-2">
                            <div className="text-xs font-bold text-[var(--accent)]">Step-by-Step Solution</div>
                            <MathText text={q.explanation || q.modelAnswer} />
                            <div className="flex justify-end pt-1">
                              <ReportMistakeButton
                                source={`Mock Test MCQ (${subject})`}
                                question={q.question}
                                answer={q.explanation || q.modelAnswer}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <textarea
                          rows={4}
                          value={theoryInputs[q.id] || ''}
                          onChange={(e) =>
                            setTheoryInputs((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder={mk.theoryPlaceholder}
                          className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
                        />

                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => void handleEvaluateTheory(q)}
                            disabled={evaluatingId === q.id}
                            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer min-h-[40px]"
                          >
                            {evaluatingId === q.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            <span>{mk.checkAnswerBtn}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setRevealedIds((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                            }
                            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer min-h-[40px]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{isRevealed ? mk.hideModelBtn : mk.revealModelBtn}</span>
                          </button>
                        </div>

                        {evalRes && (
                          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3 text-sm">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-[var(--text-primary)]">
                                {mk.evalTitle}
                              </span>
                              <span
                                className={`font-mono-nums font-bold ${
                                  evalRes.isMastered ? 'text-[var(--status-ok)]' : 'text-[var(--status-warn)]'
                                }`}
                              >
                                {evalRes.awardedMarks} / {evalRes.maxMarks} Marks
                              </span>
                            </div>

                            <p className="text-xs text-[var(--text-secondary)]">
                              <MathText text={evalRes.feedback} />
                            </p>

                            {evalRes.matchedPoints.length > 0 && (
                              <div>
                                <div className="text-xs font-semibold text-[var(--status-ok)] mb-1">
                                  {mk.matchedPointsTitle}
                                </div>
                                <ul className="list-disc pl-5 text-xs text-[var(--text-secondary)] space-y-1">
                                  {evalRes.matchedPoints.map((pt, i) => (
                                    <li key={i}>
                                      <MathText text={pt} />
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {evalRes.missedPoints.length > 0 && (
                              <div>
                                <div className="text-xs font-semibold text-[var(--status-bad)] mb-1">
                                  {mk.missedPointsTitle}
                                </div>
                                <ul className="list-disc pl-5 text-xs text-[var(--text-secondary)] space-y-1">
                                  {evalRes.missedPoints.map((pt, i) => (
                                    <li key={i}>
                                      <MathText text={pt} />
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            <div className="pt-2 border-t border-[var(--border-hairline)]">
                              <div className="text-xs font-semibold text-[var(--accent)] mb-1">
                                {mk.modelAnswerTitle}
                              </div>
                              <div className="text-xs sm:text-sm text-[var(--text-primary)]">
                                <MathText text={evalRes.improvedModelAnswer || q.modelAnswer} />
                              </div>
                              <div className="flex justify-end pt-2">
                                <ReportMistakeButton
                                  source={`Mock Test Theory Eval (${subject})`}
                                  question={q.question}
                                  answer={`${evalRes.feedback}\n\nModel Answer: ${evalRes.improvedModelAnswer || q.modelAnswer}`}
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {isRevealed && !evalRes && (
                          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2 text-sm">
                            <div className="text-xs font-bold text-[var(--accent)]">Model Answer & Marking Points</div>
                            <div className="text-[var(--text-primary)]">
                              <MathText text={q.modelAnswer} />
                            </div>
                            {q.markingPoints && q.markingPoints.length > 0 && (
                              <ul className="list-disc pl-5 text-xs text-[var(--text-muted)] space-y-1 pt-2 border-t border-[var(--border-hairline)]">
                                {q.markingPoints.map((pt, i) => (
                                  <li key={i}>
                                    <MathText text={pt} />
                                  </li>
                                ))}
                              </ul>
                            )}
                            <div className="flex justify-end pt-1">
                              <ReportMistakeButton
                                source={`Mock Test Model Answer (${subject})`}
                                question={q.question}
                                answer={q.modelAnswer}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}

              <div className="no-print flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => void loadMoreMockQuestions()}
                  disabled={loadingMoreMock}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-3 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] disabled:opacity-60 transition-colors cursor-pointer min-h-[44px]"
                >
                  {loadingMoreMock ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                  )}
                  <span>{loadingMoreMock ? mk.loadingMore : mk.loadMoreBtn}</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODE B: HIGH-FREQUENCY PYQ BANK */}
      {mode === 'pyqs' && (
        <div className="space-y-5">
          {pyqs.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center flex flex-col items-center">
              <OwlMascot mood="calm" size={84} />
              <h2 className="mt-4 text-lg font-bold text-[var(--text-primary)]">{mk.emptyPyqTitle}</h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-md">
                {mk.emptyPyqDesc}
              </p>
            </div>
          ) : (
            <>
              <div className="no-print flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[var(--text-secondary)]">{pyqSourceNote}</span>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer min-h-[40px]"
                >
                  <FileDown className="w-4 h-4" />
                  <span>{mk.downloadPdf}</span>
                </button>
              </div>

              <div className="hidden print:block pb-4 border-b border-slate-300">
                <h2 className="text-xl font-bold">
                  NightOwl PYQ Study Sheet — {subject} ({profile.board} {profile.classYear})
                </h2>
                <p className="text-xs">
                  Scope: {chapterScope} · Medium: {profile.medium}
                </p>
              </div>

              {pyqs.map((pyq, idx) => (
                <article
                  key={pyq.id}
                  className="print-card rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                    <span>
                      PYQ {idx + 1} · {pyq.chapter} · {pyq.frequencyTag}
                    </span>
                    <span className="font-mono-nums font-bold text-[var(--accent)]">
                      {pyq.marks}M · Asked: {pyq.yearsAppeared}
                    </span>
                  </div>

                  <div className="text-base font-medium text-[var(--text-primary)]">
                    <MathText text={pyq.question} />
                  </div>

                  {pyq.options && pyq.options.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-[var(--text-secondary)]">
                      {pyq.options.map((opt, oIdx) => (
                        <div key={oIdx} className="rounded-xl border border-[var(--border-hairline)] px-3 py-2">
                          <span className="font-mono-nums font-semibold mr-2">
                            {String.fromCharCode(65 + oIdx)}.
                          </span>
                          <MathText text={opt} />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2">
                    <div className="text-xs font-bold text-[var(--accent)]">Complete Model Answer</div>
                    <div className="text-sm text-[var(--text-primary)]">
                      <MathText text={pyq.modelAnswer} />
                    </div>
                    <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                      <div>
                        <strong>Examiner Tip:</strong> <MathText text={pyq.examinerTip} />
                      </div>
                      <ReportMistakeButton
                        source={`PYQ Bank (${subject})`}
                        question={pyq.question}
                        answer={pyq.modelAnswer}
                      />
                    </div>
                  </div>
                </article>
              ))}

              <div className="no-print flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => void loadMorePyqs()}
                  disabled={loadingMorePyqs}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-3 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] disabled:opacity-60 transition-colors cursor-pointer min-h-[44px]"
                >
                  {loadingMorePyqs ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                  ) : (
                    <BookOpenCheck className="w-4 h-4 text-[var(--accent)]" />
                  )}
                  <span>{loadingMorePyqs ? mk.loadingMore : mk.loadMoreBtn}</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODE C: MISTAKE VAULT */}
      {mode === 'vault' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setVaultFilter('active')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  vaultFilter === 'active'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Needs Revision ({mistakeVault.filter((m) => !m.mastered).length})
              </button>
              <button
                type="button"
                onClick={() => setVaultFilter('mastered')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  vaultFilter === 'mastered'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Sorted ({mistakeVault.filter((m) => m.mastered).length})
              </button>
            </div>
          </div>

          {filteredVault.length === 0 ? (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center flex flex-col items-center">
              <OwlMascot mood="celebrate" size={84} />
              <h2 className="mt-4 text-lg font-bold text-[var(--text-primary)]">
                {vaultFilter === 'active' ? mk.vaultEmptyActiveTitle : mk.vaultEmptyMasteredTitle}
              </h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-md">
                {vaultFilter === 'active'
                  ? mk.vaultEmptyActiveDesc
                  : mk.vaultEmptyMasteredTitle}
              </p>
            </div>
          ) : (
            filteredVault.map((item) => {
              const showRight = vaultRevealed[item.id];
              return (
                <article
                  key={item.id}
                  className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                    <span>
                      {item.subject} · {item.chapter} · {item.marks}M
                    </span>
                    <span className="font-mono-nums">Attempts: {item.attempts}</span>
                  </div>

                  {!item.mastered && (
                    <div className="rounded-xl border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-3.5 py-2 text-xs text-[var(--status-warn)] flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{mk.priorMistakeWarn}</span>
                    </div>
                  )}

                  <div className="text-base font-medium text-[var(--text-primary)]">
                    <MathText text={item.question} />
                  </div>

                  <div className="rounded-2xl border border-[var(--status-bad)]/30 bg-[var(--status-bad)]/5 p-3.5 text-xs">
                    <div className="font-semibold text-[var(--status-bad)] mb-1">{mk.vaultPrevLabel}</div>
                    <div className="text-[var(--text-secondary)] overflow-x-auto">
                      <MathText text={item.previousAnswer} />
                    </div>
                  </div>

                  {showRight && (
                    <div className="rounded-2xl border border-[var(--status-ok)]/30 bg-[var(--status-ok)]/5 p-3.5 text-xs space-y-2">
                      <div className="font-semibold text-[var(--status-ok)]">{mk.vaultRightLabel}</div>
                      <div className="text-[var(--text-primary)] overflow-x-auto">
                        <MathText text={item.correctStepOrAnswer} />
                      </div>
                      {item.missedPoints && item.missedPoints.length > 0 && (
                        <ul className="list-disc pl-5 text-[var(--text-secondary)] space-y-1">
                          {item.missedPoints.map((pt, idx) => (
                            <li key={idx}>
                              <MathText text={pt} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setVaultRevealed((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{showRight ? mk.hideRightBtn : mk.revealRightBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => markMistakeMastered(item.id, !item.mastered)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer"
                    >
                      {item.mastered ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{mk.moveBackBtn}</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{mk.markMasteredBtn}</span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      <div className="mt-8">
        <AdSlot slotLabel="Mock Tests & PYQ Sponsor" />
      </div>
      <SeoFaq faqs={MOCK_FAQS} />
    </div>
  );
};
