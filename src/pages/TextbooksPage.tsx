import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Flame,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { generateSyllabusAi, verifySyllabusIndexAi } from '../lib/geminiClient';
import { t } from '../lib/i18n';
import { prepareImageFile, preparePdfFile, type PreparedMediaPayload } from '../lib/media';
import { buildStudyCacheKey, readStudyCache, writeStudyCache } from '../lib/storage';
import { usePageSeo } from '../lib/seo';
import type {
  ChapterDifficulty,
  ExamPlan,
  StudyTask,
  SyllabusChapter,
  TextbookVerificationResult,
  VerifiedChapterItem,
} from '../types/nightowl';
import { OwlMascot } from '../components/OwlMascot';
import { AdSlot } from '../components/AdSlot';
import { SeoFaq } from '../components/SeoFaq';

const TEXTBOOK_PORTALS = [
  {
    id: 'ncert',
    name: 'NCERT Official eBooks',
    badge: 'CBSE / All India',
    url: 'https://ncert.nic.in/textbook.php',
    desc: 'Download free official NCERT chapter PDFs for Classes 1–12 across Science, Commerce, Maths & Arts.',
    matchBoards: ['CBSE', 'UP Board', 'Bihar Board', 'Rajasthan', 'Gujarat', 'Karnataka'],
  },
  {
    id: 'ebalbharati',
    name: 'eBalbharati Textbook Portal',
    badge: 'Maharashtra State Board',
    url: 'https://books.ebalbharati.in/ebook.aspx',
    desc: 'Official Maharashtra SSC & HSC (Std 9th–12th) textbooks in English, Marathi & Hindi medium.',
    matchBoards: ['Maharashtra State Board'],
  },
  {
    id: 'diksha',
    name: 'DIKSHA National Portal',
    badge: 'QR Books & State Syllabi',
    url: 'https://diksha.gov.in',
    desc: 'Government of India digital textbook library for state boards, NCERT & practice modules.',
    matchBoards: ['Tamil Nadu', 'UP Board', 'Bihar Board', 'West Bengal', 'Gujarat', 'Karnataka'],
  },
  {
    id: 'cbse-acad',
    name: 'CBSE Academic Syllabus',
    badge: 'Updated Deleted Portion & Blueprint',
    url: 'https://cbseacademic.nic.in/curriculum_2025.html',
    desc: 'Official CBSE unit-wise weightage, rationalized chapters & sample paper circulars.',
    matchBoards: ['CBSE'],
  },
  {
    id: 'cisce',
    name: 'CISCE / ICSE & ISC Syllabus',
    badge: 'ICSE / ISC',
    url: 'https://cisce.org',
    desc: 'Official ICSE (Class 10) and ISC (Class 12) regulations and subject syllabi.',
    matchBoards: ['ICSE'],
  },
];

const TEXTBOOK_FAQS = [
  {
    question: 'Why does NightOwl auto-load chapters without asking me to type?',
    answer:
      'Your Board, Class/Year, Stream, Medium, and chosen subjects in Settings are used to fetch or read cached chapters automatically the moment you switch subjects.',
  },
  {
    question: 'How does verifying with my textbook PDF or index photo work?',
    answer:
      'Boards occasionally rationalize or reorder chapters. Upload your official NCERT/eBalbharati PDF or snap a photo of the Table of Contents page—NightOwl checks every heading, flags missing or deleted chapters, and updates your Exam Planner list.',
  },
  {
    question: 'What happens when I mark subjects as Weak and build a timetable?',
    answer:
      'Weak subjects receive 2x session time and deeper revision blocks in your generated Survival Timetable while keeping the final 2–3 days before your exam strictly for revision.',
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

export const TextbooksPage: React.FC = () => {
  const navigate = useNavigate();
  const { profile, prefs, activeSubjects, setExamPlans, setQuota, openSettings, syllabusSyncTick } = useStudy();
  const copy = t(prefs.uiLanguage);
  const tb = copy.textbooks;

  usePageSeo({
    title: 'Auto-Syllabus, NCERT/eBalbharati Links & Textbook Verifier | NightOwl',
    description:
      'Auto-load official board chapters, tap weak subjects to build a survival timetable, access NCERT & eBalbharati portals, and verify chapters via PDF or index photo.',
    faqs: TEXTBOOK_FAQS,
  });

  const today = toDateStr(new Date());
  const [selectedSubject, setSelectedSubject] = useState(activeSubjects[0] || 'Physics');
  const [weakSubjects, setWeakSubjects] = useState<string[]>([]);
  const [examDate, setExamDate] = useState(addDays(today, 18));
  const [chapters, setChapters] = useState<VerifiedChapterItem[]>([]);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [chapterSourceNote, setChapterSourceNote] = useState<string | null>(null);
  const [chapterError, setChapterError] = useState<string | null>(null);
  const [buildingTimetable, setBuildingTimetable] = useState(false);

  // Textbook Verification state
  const [media, setMedia] = useState<PreparedMediaPayload | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [preparingMedia, setPreparingMedia] = useState(false);
  const [indexNotes, setIndexNotes] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verification, setVerification] = useState<TextbookVerificationResult | null>(null);
  const [appliedFix, setAppliedFix] = useState(false);

  const lastLoadedKeyRef = useRef<string>('');

  useEffect(() => {
    setSelectedSubject((prev) => (activeSubjects.includes(prev) ? prev : activeSubjects[0] || prev));
  }, [activeSubjects]);

  const loadChaptersForSubject = useCallback(
    async (subj: string, forceNetwork = false): Promise<VerifiedChapterItem[]> => {
      const cleanSubj = subj.trim();
      if (!cleanSubj) return [];
      const cacheKey = buildStudyCacheKey([
        profile.board,
        profile.classYear,
        profile.stream,
        profile.medium,
        cleanSubj,
      ]);

      if (!forceNetwork) {
        const cached = readStudyCache<VerifiedChapterItem[]>('syllabus', cacheKey);
        if (cached && cached.length > 0) {
          return cached;
        }
      }

      const res = await generateSyllabusAi({
        board: profile.board,
        classYear: profile.classYear,
        stream: profile.stream,
        medium: profile.medium,
        subject: cleanSubj,
        forceRefresh: forceNetwork,
      });

      if (res.quota) setQuota(res.quota);
      const formatted: VerifiedChapterItem[] = res.chapters.map((c) => ({
        title: c.title,
        weightageHint: c.weightageHint,
        estimatedHours: Number(c.estimatedHours) || 3,
      }));
      writeStudyCache('syllabus', cacheKey, formatted);
      return formatted;
    },
    [profile.board, profile.classYear, profile.medium, profile.stream, setQuota]
  );

  const handleManualRefreshSyllabus = async () => {
    const cleanSubj = selectedSubject.trim();
    if (!cleanSubj || loadingChapters) return;
    setChapterError(null);
    setLoadingChapters(true);
    try {
      const list = await loadChaptersForSubject(cleanSubj, true);
      setChapters(list);
      setChapterSourceNote(
        `Re-fetched all ${list.length} official chapters for ${profile.classYear} ${cleanSubj} (${profile.board})`
      );
    } catch (err) {
      setChapterError(err instanceof Error ? err.message : 'Unable to refresh syllabus right now.');
    } finally {
      setLoadingChapters(false);
    }
  };

  // Auto-load official chapters automatically whenever saved Board/Class/Stream/Subject or background sync changes (zero typing)
  useEffect(() => {
    const cleanSubj = selectedSubject.trim();
    if (!cleanSubj) return;
    const key = buildStudyCacheKey([
      profile.board,
      profile.classYear,
      profile.stream,
      profile.medium,
      cleanSubj,
    ]);
    if (lastLoadedKeyRef.current === key && syllabusSyncTick === 0) return;

    let cancelled = false;
    setChapterError(null);
    setVerification(null);
    setAppliedFix(false);

    const cached = readStudyCache<VerifiedChapterItem[]>('syllabus', key);
    if (cached && cached.length > 0) {
      lastLoadedKeyRef.current = key;
      setChapters(cached);
      setChapterSourceNote(`Auto-loaded all ${cached.length} official chapters for ${cleanSubj} (offline cache)`);
      setLoadingChapters(false);
      return;
    }

    if (lastLoadedKeyRef.current === key) return;
    lastLoadedKeyRef.current = key;

    setLoadingChapters(true);
    setChapterSourceNote(null);
    void loadChaptersForSubject(cleanSubj)
      .then((list) => {
        if (cancelled) return;
        setChapters(list);
        setChapterSourceNote(
          `Auto-loaded all ${list.length} official chapters for ${profile.classYear} ${cleanSubj} (${profile.board})`
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setChapterError(err instanceof Error ? err.message : 'Unable to auto-load syllabus.');
      })
      .finally(() => {
        if (!cancelled) setLoadingChapters(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSubject, profile, loadChaptersForSubject, syllabusSyncTick]);

  const toggleWeakSubject = (subj: string) => {
    setWeakSubjects((prev) =>
      prev.includes(subj) ? prev.filter((s) => s !== subj) : [...prev, subj]
    );
  };

  const buildTimetableFromWeakSubjects = async () => {
    const chosenSubjects = weakSubjects.length > 0 ? weakSubjects : [selectedSubject];
    setBuildingTimetable(true);
    setChapterError(null);

    try {
      const allSelectedChapters: SyllabusChapter[] = [];
      const weightedUnits: Array<{ subject: string; title: string; difficulty: ChapterDifficulty; mins: number }> = [];

      for (const subj of chosenSubjects) {
        const isWeak = weakSubjects.includes(subj);
        const list =
          subj === selectedSubject && chapters.length > 0
            ? chapters
            : await loadChaptersForSubject(subj);

        list.forEach((ch, idx) => {
          const diff: ChapterDifficulty = isWeak ? 'Weak' : idx % 2 === 0 ? 'Medium' : 'Strong';
          allSelectedChapters.push({
            id: `tb-ch-${subj}-${idx}-${Date.now()}`,
            title: chosenSubjects.length > 1 ? `${subj}: ${ch.title}` : ch.title,
            weightageHint: ch.weightageHint,
            estimatedHours: Number(ch.estimatedHours) || 3,
            selected: true,
            difficulty: diff,
          });

          const weight = diff === 'Weak' ? 2.0 : diff === 'Medium' ? 1.5 : 1.0;
          const totalMins = Math.round((Number(ch.estimatedHours) || 2.5) * 40 * weight);
          const sessions = isWeak ? 2 : 1;
          const perSession = Math.max(30, Math.round(totalMins / sessions));
          for (let s = 0; s < sessions; s++) {
            weightedUnits.push({
              subject: subj,
              title: isWeak ? `${subj}: ${ch.title} (2x Weak Focus)` : `${subj}: ${ch.title}`,
              difficulty: diff,
              mins: perSession,
            });
          }
        });
      }

      if (weightedUnits.length === 0) {
        setChapterError('No chapters loaded yet to build a timetable.');
        return;
      }

      const [y1, m1, d1] = today.split('-').map(Number);
      const [y2, m2, d2] = examDate.split('-').map(Number);
      const totalDays = Math.max(
        3,
        Math.round((new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime()) / 86400000)
      );
      const revisionDays = totalDays >= 8 ? 3 : 2;
      const studyDays = Math.max(1, totalDays - revisionDays);

      const tasks: StudyTask[] = weightedUnits.map((unit, idx) => {
        const dayOffset = Math.floor((idx / weightedUnits.length) * studyDays);
        return {
          id: `tb-task-${Date.now()}-${idx}`,
          date: addDays(today, Math.min(dayOffset, studyDays - 1)),
          subject: unit.subject,
          chapterTitle: unit.title,
          difficulty: unit.difficulty,
          durationMins: unit.mins,
          isRevision: false,
          completed: false,
        };
      });

      for (let r = 0; r < revisionDays; r++) {
        tasks.push({
          id: `tb-rev-${Date.now()}-${r}`,
          date: addDays(today, studyDays + r),
          subject: chosenSubjects.join(', '),
          chapterTitle:
            r === revisionDays - 1
              ? 'Final Mock & Formula Sheet Revision'
              : `Weak-Subject Revision Pass ${r + 1}`,
          difficulty: 'Weak',
          durationMins: 120,
          isRevision: true,
          completed: false,
        });
      }

      const subjectLabel = chosenSubjects.length > 1 ? `${chosenSubjects.length} Subjects` : chosenSubjects[0];
      const newPlan: ExamPlan = {
        id: `plan-${Date.now()}`,
        examName: weakSubjects.length > 0 ? 'Weak-Subject Rescue Plan' : 'Syllabus Survival Run',
        subject: subjectLabel,
        examDate,
        chapters: allSelectedChapters,
        tasks,
        createdAt: new Date().toISOString(),
      };

      setExamPlans((prev) => [newPlan, ...prev]);
      navigate('/exam-planner');
    } catch (err) {
      setChapterError(err instanceof Error ? err.message : 'Unable to build timetable right now.');
    } finally {
      setBuildingTimetable(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVerifyError(null);
    setPreparingMedia(true);
    setPdfFile(null);
    try {
      const prepared = await prepareImageFile(file, 1200, 0.8);
      setMedia(prepared);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setPreparingMedia(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVerifyError(null);
    setPreparingMedia(true);
    try {
      setPdfFile(file);
      const prepared = await preparePdfFile(file, 1, 6);
      setMedia(prepared);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Failed to read PDF.');
    } finally {
      setPreparingMedia(false);
    }
  };

  const switchPdfPage = async (targetPage: number) => {
    if (!pdfFile || !media?.pageCount) return;
    const clamped = Math.max(1, Math.min(media.pageCount, targetPage));
    if (clamped === media.selectedPage) return;
    setPreparingMedia(true);
    try {
      const prepared = await preparePdfFile(pdfFile, clamped, 6);
      setMedia(prepared);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Could not change PDF page.');
    } finally {
      setPreparingMedia(false);
    }
  };

  const runTextbookVerification = async () => {
    if (!media && indexNotes.trim().length < 10) {
      setVerifyError(
        prefs.uiLanguage === 'hinglish'
          ? 'Pehle textbook ka PDF, Index photo upload kar ya index text paste kar!'
          : 'Upload your textbook PDF or Table of Contents photo first (or paste index text).'
      );
      return;
    }

    setVerifyError(null);
    setVerifying(true);
    setAppliedFix(false);
    try {
      const res = await verifySyllabusIndexAi({
        board: profile.board,
        classYear: profile.classYear,
        stream: profile.stream,
        medium: profile.medium,
        subject: selectedSubject,
        currentChapters: chapters,
        extractedPdfText: media?.extractedText || '',
        imageBase64: media?.imageBase64 || '',
        imageMimeType: media?.imageMimeType || 'image/jpeg',
        customNotes: indexNotes.trim(),
      });

      if (res.quota) setQuota(res.quota);
      setVerification(res.verification);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Verification failed right now.');
    } finally {
      setVerifying(false);
    }
  };

  const applyVerifiedChapters = () => {
    if (!verification || verification.verifiedChapters.length === 0) return;
    const cacheKey = buildStudyCacheKey([
      profile.board,
      profile.classYear,
      profile.stream,
      profile.medium,
      selectedSubject,
    ]);
    writeStudyCache('syllabus', cacheKey, verification.verifiedChapters);
    setChapters(verification.verifiedChapters);
    setAppliedFix(true);
    setChapterSourceNote(
      `Verified against textbook (${verification.verifiedChapters.length} chapters saved)`
    );
  };

  const orderedPortals = useMemo(() => {
    return [...TEXTBOOK_PORTALS].sort((a, b) => {
      const aMatch = a.matchBoards.includes(profile.board) ? 1 : 0;
      const bMatch = b.matchBoards.includes(profile.board) ? 1 : 0;
      return bMatch - aMatch;
    });
  }, [profile.board]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[var(--accent)]">{tb.tag}</div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
            {tb.title}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] max-w-3xl">{tb.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => openSettings('profile')}
          className="self-start md:self-auto inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)] transition-colors cursor-pointer shrink-0"
        >
          <span>
            {profile.classYear} {profile.stream} · {profile.board} · Swap
          </span>
        </button>
      </div>

      {/* Section 1: Auto-Loaded Course Subjects + Weak-Subject Timetable Builder */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">{tb.subjectsTitle}</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Tap a subject to view its auto-loaded chapters, or flag Weak ones for 2x study time.
              </p>
            </div>
            <OwlMascot mood="calm" size={44} />
          </div>

          <div className="space-y-2.5">
            {activeSubjects.map((subj) => {
              const isActive = selectedSubject === subj;
              const isWeak = weakSubjects.includes(subj);
              return (
                <div
                  key={subj}
                  className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition-colors ${
                    isActive
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSubject(subj)}
                    className="flex items-center gap-2.5 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <BookOpen
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                      }`}
                    />
                    <span className="text-sm font-bold text-[var(--text-primary)] truncate">{subj}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleWeakSubject(subj)}
                    className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                      isWeak
                        ? 'border-[var(--status-bad)]/50 bg-[var(--status-bad)]/15 text-[var(--status-bad)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>{isWeak ? tb.weakMarkedLabel : tb.weakToggleLabel}</span>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Target Exam Date (D-Day)
              </span>
              <input
                type="date"
                min={addDays(today, 2)}
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-mono-nums text-[var(--text-primary)]"
              />
            </div>

            <button
              type="button"
              onClick={() => void buildTimetableFromWeakSubjects()}
              disabled={buildingTimetable}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 py-3 text-xs sm:text-sm font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer min-h-[44px]"
            >
              {buildingTimetable ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CalendarClock className="w-4 h-4" />
              )}
              <span>
                {tb.buildTimetableBtn}{' '}
                {weakSubjects.length > 0 ? `(${weakSubjects.length} Weak)` : `(${selectedSubject})`}
              </span>
            </button>
          </div>
        </div>

        {/* Right Card: Auto-Loaded Official Chapters Preview */}
        <div className="lg:col-span-6 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {selectedSubject} — Official Chapters ({chapters.length})
              </h2>
              {chapterSourceNote && (
                <p className="text-xs text-[var(--status-ok)] mt-0.5">{chapterSourceNote}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleManualRefreshSyllabus()}
              disabled={loadingChapters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingChapters ? 'animate-spin' : ''}`} />
              <span>{tb.refreshBtn}</span>
            </button>
          </div>

          {chapterError && (
            <div className="rounded-xl border border-[var(--status-bad)]/40 bg-[var(--status-bad)]/10 px-3.5 py-2.5 text-xs text-[var(--status-bad)]">
              {chapterError}
            </div>
          )}

          {loadingChapters && chapters.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6 text-center text-xs text-[var(--text-secondary)]">
              Auto-fetching official chapters for {profile.classYear} {selectedSubject} ({profile.board})...
            </div>
          ) : chapters.length > 0 ? (
            <div className="max-h-96 overflow-y-auto space-y-2 pr-1">
              {chapters.map((ch, idx) => (
                <div
                  key={`${ch.title}-${idx}`}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-mono-nums text-[var(--accent)] font-bold shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                        {ch.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {ch.weightageHint} · ~{ch.estimatedHours}h
                      </div>
                    </div>
                  </div>
                  {ch.verifiedFromTextbook && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--status-ok)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--status-ok)] shrink-0">
                      <ShieldCheck className="w-3 h-3" />
                      <span>Book Verified</span>
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6 text-center text-xs text-[var(--text-muted)]">
              Pick any subject on the left to load chapters.
            </div>
          )}
        </div>
      </section>

      {/* Section 2: Textbook PDF / Index Photo Verifier */}
      <section className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">{tb.verifyTitle}</h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">{tb.verifySub}</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer min-h-[44px]">
                <FileText className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>{tb.uploadPdfBtn}</span>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={handlePdfUpload}
                  className="hidden"
                />
              </label>

              <label className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer min-h-[44px]">
                <Camera className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>{tb.uploadPhotoBtn}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
            </div>

            {preparingMedia && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                <span>Reading textbook pages & preparing preview...</span>
              </div>
            )}

            {media && !preparingMedia && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text-primary)] truncate">
                    {media.fileName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setMedia(null);
                      setPdfFile(null);
                    }}
                    aria-label="Remove file"
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--status-bad)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {media.previewDataUrl && (
                  <img
                    src={media.previewDataUrl}
                    alt="Textbook index preview"
                    className="w-full max-h-56 object-contain rounded-xl bg-white border border-[var(--border-hairline)]"
                  />
                )}

                {media.kind === 'pdf' && (media.pageCount || 1) > 1 && (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void switchPdfPage((media.selectedPage || 1) - 1)}
                      disabled={(media.selectedPage || 1) <= 1}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <span className="text-xs font-mono-nums text-[var(--text-secondary)]">
                      Page {media.selectedPage || 1} / {media.pageCount} (scanning 6 pages from here)
                    </span>
                    <button
                      type="button"
                      onClick={() => void switchPdfPage((media.selectedPage || 1) + 1)}
                      disabled={(media.selectedPage || 1) >= (media.pageCount || 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <textarea
              rows={3}
              value={indexNotes}
              onChange={(e) => setIndexNotes(e.target.value)}
              placeholder="Optional: paste chapter index lines or tell us e.g. 'Chapter 4 was deleted in 2025 edition'..."
              className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs sm:text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
            />

            {verifyError && (
              <div className="rounded-xl border border-[var(--status-bad)]/40 bg-[var(--status-bad)]/10 px-3.5 py-2.5 text-xs text-[var(--status-bad)]">
                {verifyError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void runTextbookVerification()}
              disabled={verifying || preparingMedia}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer min-h-[44px]"
            >
              {verifying ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{verifying ? 'Matching chapters with your textbook...' : tb.verifyBtn}</span>
            </button>
          </div>

          <div className="lg:col-span-7">
            {!verification ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6 text-center space-y-2">
                <ShieldCheck className="w-8 h-8 text-[var(--accent)] mx-auto" />
                <div className="text-sm font-bold text-[var(--text-primary)]">
                  Compare App Chapters vs. Your Real Textbook
                </div>
                <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                  If your state board or NCERT rationalized chapters this year, upload your PDF (jump to the Contents page) or snap a photo of the index page to sync 100% accurately.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[var(--accent)]">
                      {verification.detectedBookTitle}
                    </div>
                    <p className="text-xs sm:text-sm text-[var(--text-primary)] mt-1">
                      {verification.summary}
                    </p>
                  </div>
                  <span className="rounded-xl border border-[var(--status-ok)]/40 bg-[var(--status-ok)]/15 px-3 py-1 text-xs font-bold text-[var(--status-ok)] font-mono-nums">
                    {verification.matchedCount} matched
                  </span>
                </div>

                {(verification.missingFromApp.length > 0 || verification.extraInApp.length > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {verification.missingFromApp.length > 0 && (
                      <div className="rounded-xl border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 p-3 space-y-1">
                        <div className="font-bold text-[var(--status-warn)] flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Found in Book (Added)</span>
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-secondary)]">
                          {verification.missingFromApp.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {verification.extraInApp.length > 0 && (
                      <div className="rounded-xl border border-[var(--status-bad)]/40 bg-[var(--status-bad)]/10 p-3 space-y-1">
                        <div className="font-bold text-[var(--status-bad)] flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5" />
                          <span>Deleted / Extra (Removed)</span>
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-secondary)]">
                          {verification.extraInApp.map((ex, i) => (
                            <li key={i}>{ex}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {verification.verifiedChapters.map((ch, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-[var(--text-primary)] truncate">
                        {idx + 1}. {ch.title}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                        {ch.weightageHint}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {appliedFix ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--status-ok)]">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{tb.appliedBadge}</span>
                    </span>
                  ) : (
                    <span className="text-xs text-[var(--text-muted)]">
                      Apply to replace the active {selectedSubject} chapter list everywhere in NightOwl.
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={applyVerifiedChapters}
                    className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer"
                  >
                    {tb.applyFixBtn}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 3: Official NCERT & eBalbharati Textbook Portals */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">{tb.portalsTitle}</h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">{tb.portalsSub}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {orderedPortals.map((portal) => {
            const isRecommended = portal.matchBoards.includes(profile.board);
            return (
              <a
                key={portal.id}
                href={portal.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`group rounded-2xl border p-5 flex flex-col justify-between gap-3 transition-colors ${
                  isRecommended
                    ? 'border-[var(--accent)]/60 bg-[var(--bg-surface)] hover:border-[var(--accent)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--accent)]">
                      {isRecommended ? `Recommended for ${profile.board}` : portal.badge}
                    </span>
                    <ExternalLink className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent)] shrink-0" />
                  </div>
                  <div className="text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                    {portal.name}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{portal.desc}</p>
                </div>
                <div className="text-[11px] font-semibold text-[var(--accent)]">
                  Open official portal →
                </div>
              </a>
            );
          })}
        </div>
      </section>

      <AdSlot slotLabel="Textbooks & Syllabus Sponsor" />
      <SeoFaq faqs={TEXTBOOK_FAQS} />
    </div>
  );
};
