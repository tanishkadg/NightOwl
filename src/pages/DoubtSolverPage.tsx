import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { solveDoubtPass1Ai, verifyDoubtPass2Ai } from '../lib/geminiClient';
import { t } from '../lib/i18n';
import { prepareImageFile, preparePdfFile, type PreparedMediaPayload } from '../lib/media';
import { readStorage, writeStorage } from '../lib/storage';
import { usePageSeo } from '../lib/seo';
import type { DoubtSolution } from '../types/nightowl';
import { MathText } from '../components/MathText';
import { OwlMascot } from '../components/OwlMascot';
import { AdSlot } from '../components/AdSlot';
import { SeoFaq } from '../components/SeoFaq';
import { ReportMistakeButton } from '../components/ReportMistakeButton';

const DOUBTS_STORAGE_KEY = 'nightowl_doubts';

const DOUBT_FAQS = [
  {
    question: 'How does the Two-Pass Double-Verified check work?',
    answer:
      'Pass 1 reads your photo, PDF, or typed question and solves it step-by-step in KaTeX math. Pass 2 independently re-audits every number, sign flip, formula substitution, and unit—catching and fixing slips before stamping the Double-Verified badge.',
  },
  {
    question: 'Can I upload handwritten notebook photos or multi-page PDF question papers?',
    answer:
      'Yes! Snap a clear photo with your phone camera, pick a screenshot, or upload a PDF and switch to the exact page number before solving.',
  },
  {
    question: 'Do my solved doubts stay saved if I lose internet later?',
    answer:
      'Yes, all solved step-by-step explanations and verification audits are automatically saved locally on your device for instant offline revision.',
  },
];

export const DoubtSolverPage: React.FC = () => {
  const { profile, prefs, setQuota } = useStudy();
  const copy = t(prefs.uiLanguage);
  const dCopy = copy.doubt;

  usePageSeo({
    title: 'Camera & PDF Doubt Solver (Double-Verified Math) | NightOwl',
    description:
      'Snap a photo or upload a PDF question for step-by-step KaTeX solutions verified by a two-pass calculation audit.',
    faqs: DOUBT_FAQS,
  });

  const [media, setMedia] = useState<PreparedMediaPayload | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [preparingMedia, setPreparingMedia] = useState(false);
  const [solvePhase, setSolvePhase] = useState<'idle' | 'pass1' | 'pass2'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<DoubtSolution[]>(() =>
    readStorage<DoubtSolution[]>(DOUBTS_STORAGE_KEY, [])
  );
  const [activeId, setActiveId] = useState<string | null>(() => {
    const saved = readStorage<DoubtSolution[]>(DOUBTS_STORAGE_KEY, []);
    return saved[0]?.id || null;
  });

  const activeSolution = history.find((item) => item.id === activeId) || history[0] || null;

  const persistHistory = (next: DoubtSolution[]) => {
    const capped = next.slice(0, 15);
    setHistory(capped);
    writeStorage(DOUBTS_STORAGE_KEY, capped);
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setPreparingMedia(true);
    setPdfFile(null);
    try {
      const prepared = await prepareImageFile(file, 1200, 0.8);
      setMedia(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image.');
    } finally {
      setPreparingMedia(false);
    }
  };

  const handlePdfPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setPreparingMedia(true);
    try {
      setPdfFile(file);
      const prepared = await preparePdfFile(file, 1, 3);
      setMedia(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read PDF file.');
    } finally {
      setPreparingMedia(false);
    }
  };

  const switchPdfPage = async (targetPage: number) => {
    if (!pdfFile || !media?.pageCount) return;
    const clamped = Math.max(1, Math.min(media.pageCount, targetPage));
    if (clamped === media.selectedPage) return;
    setPreparingMedia(true);
    setError(null);
    try {
      const prepared = await preparePdfFile(pdfFile, clamped, 3);
      setMedia(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not switch PDF page.');
    } finally {
      setPreparingMedia(false);
    }
  };

  const clearAttachment = () => {
    setMedia(null);
    setPdfFile(null);
  };

  const solveDoubt = async () => {
    if (!media && questionText.trim().length < 4) {
      setError(
        prefs.uiLanguage === 'hinglish'
          ? 'Bhai pehle photo/PDF daal ya kam se kam sawal toh likh!'
          : 'Upload a question photo/PDF or type your question first!'
      );
      return;
    }

    setError(null);
    setSolvePhase('pass1');

    try {
      // Pass 1: Read & Step-by-Step Solve
      const pass1Res = await solveDoubtPass1Ai({
        board: profile.board,
        classYear: profile.classYear,
        stream: profile.stream,
        medium: profile.medium,
        questionText: questionText.trim(),
        extractedPdfText: media?.extractedText || '',
        imageBase64: media?.imageBase64 || '',
        imageMimeType: media?.imageMimeType || 'image/jpeg',
      });

      if (pass1Res.quota) setQuota(pass1Res.quota);

      // Pass 2: Independent Verification Audit
      setSolvePhase('pass2');
      const pass2Res = await verifyDoubtPass2Ai({
        board: profile.board,
        classYear: profile.classYear,
        stream: profile.stream,
        detectedQuestion: pass1Res.solution.detectedQuestion,
        keyFormula: pass1Res.solution.keyFormula,
        pass1Steps: pass1Res.solution.steps,
        pass1Answer: pass1Res.solution.finalAnswer,
        questionText: questionText.trim(),
        extractedPdfText: media?.extractedText || '',
        imageBase64: media?.imageBase64 || '',
        imageMimeType: media?.imageMimeType || 'image/jpeg',
      });

      const ver = pass2Res.verification;
      const newEntry: DoubtSolution = {
        id: `doubt-${Date.now()}`,
        detectedQuestion: pass1Res.solution.detectedQuestion,
        subjectHint: pass1Res.solution.subjectHint || profile.stream,
        keyFormula: pass1Res.solution.keyFormula,
        pass1Steps: pass1Res.solution.steps || [],
        pass1Answer: pass1Res.solution.finalAnswer || '',
        finalSteps:
          Array.isArray(ver.finalSteps) && ver.finalSteps.length > 0
            ? ver.finalSteps
            : pass1Res.solution.steps || [],
        finalAnswer: ver.finalAnswer || pass1Res.solution.finalAnswer || '',
        verificationStatus: ver.verificationStatus || 'double-verified',
        checks: Array.isArray(ver.checks) ? ver.checks : [],
        correctionNote: ver.correctionNote || '',
        confidenceNote: ver.confidenceNote || '',
        sourceType: media?.kind === 'pdf' ? 'pdf' : media?.kind === 'image' ? 'photo' : 'text',
        createdAt: new Date().toISOString(),
      };

      persistHistory([newEntry, ...history]);
      setActiveId(newEntry.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to solve this doubt right now.');
    } finally {
      setSolvePhase('idle');
    }
  };

  const deleteHistoryItem = (id: string) => {
    const next = history.filter((item) => item.id !== id);
    persistHistory(next);
    if (activeId === id) {
      setActiveId(next[0]?.id || null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-[var(--accent)]">{dCopy.tag}</div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
          {dCopy.title}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] max-w-3xl">{dCopy.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Upload Camera/Photo/PDF + Optional Clue */}
        <section className="lg:col-span-5 space-y-5">
          <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Camera / Photo Upload */}
              <label className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer min-h-[44px]">
                <Camera className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>{dCopy.uploadPhotoBtn}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImagePick}
                  className="hidden"
                />
              </label>

              {/* PDF Question Upload */}
              <label className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-3 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer min-h-[44px]">
                <FileText className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span>{dCopy.uploadPdfBtn}</span>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={handlePdfPick}
                  className="hidden"
                />
              </label>
            </div>

            {/* Mobile Direct Camera Shortcut */}
            <label className="sm:hidden flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--accent)]/50 bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
              <ImageIcon className="w-4 h-4 text-[var(--accent)]" />
              <span>Open Live Camera</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleImagePick}
                className="hidden"
              />
            </label>

            {preparingMedia && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 flex items-center gap-2.5 text-xs text-[var(--text-secondary)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                <span>Preparing crisp preview for Gemini Vision...</span>
              </div>
            )}

            {/* Preview Card for Uploaded Photo or PDF Page */}
            {media && !preparingMedia && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text-primary)] truncate">
                    {media.fileName}
                  </span>
                  <button
                    type="button"
                    onClick={clearAttachment}
                    aria-label="Remove attachment"
                    className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--status-bad)] cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {media.previewDataUrl && (
                  <img
                    src={media.previewDataUrl}
                    alt="Uploaded question preview"
                    className="w-full max-h-64 object-contain rounded-xl bg-white border border-[var(--border-hairline)]"
                  />
                )}

                {media.kind === 'pdf' && (media.pageCount || 1) > 1 && (
                  <div className="flex items-center justify-between gap-2 pt-1">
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
                      Page {media.selectedPage || 1} / {media.pageCount}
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

            <label className="block">
              <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1.5">
                {dCopy.extraPromptLabel}
              </span>
              <textarea
                rows={4}
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder={dCopy.extraPromptPlaceholder}
                className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
              />
            </label>

            {error && (
              <div className="rounded-xl border border-[var(--status-bad)]/40 bg-[var(--status-bad)]/10 px-3.5 py-2.5 text-xs text-[var(--status-bad)]">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={() => void solveDoubt()}
              disabled={solvePhase !== 'idle' || preparingMedia}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer min-h-[44px]"
            >
              {solvePhase !== 'idle' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {solvePhase === 'pass1'
                  ? dCopy.pass1Label
                  : solvePhase === 'pass2'
                    ? dCopy.pass2Label
                    : dCopy.solveBtn}
              </span>
            </button>

            {solvePhase !== 'idle' && (
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      solvePhase === 'pass1' ? 'bg-[var(--accent)] animate-pulse' : 'bg-[var(--status-ok)]'
                    }`}
                  />
                  <span>{dCopy.pass1Label}</span>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      solvePhase === 'pass2'
                        ? 'bg-[var(--accent)] animate-pulse'
                        : 'bg-[var(--text-muted)]/40'
                    }`}
                  />
                  <span>{dCopy.pass2Label}</span>
                </div>
              </div>
            )}
          </div>

          {/* Saved Offline Doubts History */}
          {history.length > 0 && (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">{dCopy.historyTitle}</h2>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {history.map((item) => {
                  const selected = activeSolution?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveId(item.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {item.detectedQuestion}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5">
                          <ShieldCheck className="w-3 h-3 text-[var(--status-ok)] shrink-0" />
                          <span className="truncate">{item.subjectHint}</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteHistoryItem(item.id)}
                        aria-label="Delete doubt"
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--status-bad)] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Double-Verified KaTeX Solution */}
        <section className="lg:col-span-7">
          {!activeSolution ? (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center flex flex-col items-center">
              <OwlMascot mood="thinking" size={88} />
              <h2 className="mt-4 text-lg font-bold text-[var(--text-primary)]">{dCopy.emptyTitle}</h2>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-md">{dCopy.emptyDesc}</p>
            </div>
          ) : (
            <div className="print-card rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
              {/* Header + Double-Verified Badge */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
                <span className="text-xs font-semibold text-[var(--text-muted)]">
                  {activeSolution.subjectHint} · {activeSolution.sourceType.toUpperCase()}
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                    activeSolution.verificationStatus === 'needs-review'
                      ? 'border-[var(--status-warn)]/40 bg-[var(--status-warn)]/15 text-[var(--status-warn)]'
                      : 'border-[var(--status-ok)]/40 bg-[var(--status-ok)]/15 text-[var(--status-ok)]'
                  }`}
                >
                  {activeSolution.verificationStatus === 'needs-review' ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>
                    {activeSolution.verificationStatus === 'corrected-and-verified'
                      ? dCopy.correctedBadge
                      : activeSolution.verificationStatus === 'needs-review'
                        ? dCopy.reviewBadge
                        : dCopy.verifiedBadge}
                  </span>
                </span>
              </div>

              {/* Correction Callout if Pass 2 caught a Pass 1 slip */}
              {activeSolution.verificationStatus === 'corrected-and-verified' &&
                activeSolution.correctionNote && (
                  <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-4 py-3 text-xs text-[var(--text-primary)]">
                    <span className="font-bold text-[var(--accent)]">Pass 2 Catch & Fix: </span>
                    <MathText text={activeSolution.correctionNote} />
                  </div>
                )}

              {/* Detected Question */}
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {dCopy.detectedLabel}
                </div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  <MathText text={activeSolution.detectedQuestion} />
                </div>
              </div>

              {/* Key Formula */}
              {activeSolution.keyFormula && (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                    {dCopy.formulaLabel}
                  </div>
                  <div className="text-sm text-[var(--text-primary)]">
                    <MathText text={activeSolution.keyFormula} />
                  </div>
                </div>
              )}

              {/* Step-by-Step KaTeX Solution */}
              <div className="space-y-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {dCopy.stepsLabel}
                </h2>
                <div className="space-y-2.5">
                  {activeSolution.finalSteps.map((step, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 flex items-start gap-3"
                    >
                      <span className="w-6 h-6 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold font-mono-nums flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <div className="text-sm text-[var(--text-primary)] flex-1 min-w-0">
                        <MathText text={step} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Final Answer */}
              <div className="rounded-2xl border border-[var(--status-ok)]/40 bg-[var(--status-ok)]/10 p-4 space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--status-ok)]">
                  {dCopy.finalAnswerLabel}
                </div>
                <div className="text-base font-bold text-[var(--text-primary)]">
                  <MathText text={activeSolution.finalAnswer} />
                </div>
                <div className="pt-1 flex justify-end">
                  <ReportMistakeButton
                    source="Doubt Solver"
                    question={activeSolution.detectedQuestion}
                    answer={`${activeSolution.finalSteps.join('\n')}\n\nFinal Answer: ${activeSolution.finalAnswer}`}
                  />
                </div>
              </div>

              {/* Pass 2 Calculation Audit Checklist */}
              {activeSolution.checks.length > 0 && (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-[var(--text-primary)]">
                      {dCopy.auditLabel}
                    </h3>
                    {activeSolution.confidenceNote && (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {activeSolution.confidenceNote}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeSolution.checks.map((chk, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                      >
                        {chk.passed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-ok)] shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-[var(--status-warn)] shrink-0 mt-0.5" />
                        )}
                        <span className="text-[var(--text-secondary)]">
                          <MathText text={chk.stepCheck} />
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <AdSlot slotLabel="Doubt Solver Sponsor" />
      <SeoFaq faqs={DOUBT_FAQS} />
    </div>
  );
};
