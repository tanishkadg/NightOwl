import React, { useEffect, useMemo, useState } from 'react';
import LZString from 'lz-string';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  CheckCircle2,
  FileUp,
  Layers,
  Loader2,
  Printer,
  RotateCw,
  Share2,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { apiPost } from '../lib/storage';
import { usePageSeo } from '../lib/seo';
import type { AiQuotaInfo, FlashcardItem, StudyDeck } from '../types/nightowl';
import { MathText } from '../components/MathText';
import { OwlMascot } from '../components/OwlMascot';
import { AdSlot } from '../components/AdSlot';
import { SeoFaq } from '../components/SeoFaq';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const QUIZ_FAQS = [
  {
    question: 'Can I upload a PDF textbook chapter instead of copy-pasting text?',
    answer:
      'Yes! NightOwl parses .txt and .pdf files 100% locally in your browser without uploading your files to any third-party server, extracting up to 4,000 words for flashcard and MCQ generation.',
  },
  {
    question: 'How does sharing decks via URL link work with zero backend storage?',
    answer:
      'When you click Share Deck, NightOwl compresses the flashcards and MCQs directly into the URL hash (#deck=...) using LZ-String compression. Anyone opening your link imports the full deck immediately.',
  },
  {
    question: 'Do wrong quiz answers sync with the Mistake Vault?',
    answer:
      'Yes. Any MCQ answered incorrectly in Quiz Mode is automatically added to your Mistake Vault so you can revise it before exams.',
  },
];

export const QuizMakerPage: React.FC = () => {
  usePageSeo({
    title: 'Instant Notes-to-Flashcard & Quiz Maker | NightOwl',
    description:
      'Convert pasted notes, .txt, or .pdf chapters into KaTeX flashcards and 4-option MCQs with 3D flip cards, spaced repetition, URL sharing, and PDF export.',
    faqs: QUIZ_FAQS,
  });

  const { profile, decks, setDecks, setQuota, logMistake } = useStudy();
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>('Medium');
  const [parsingFile, setParsingFile] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);

  const [activeDeckId, setActiveDeckId] = useState<string | null>(decks[0]?.id || null);
  const [viewMode, setViewMode] = useState<'flashcards' | 'quiz'>('flashcards');

  // Flashcard mode state
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Quiz mode state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  // Import shared deck from URL hash (#deck=...)
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith('#deck=')) return;
    try {
      const encoded = hash.slice(6);
      const json = LZString.decompressFromEncodedURIComponent(encoded);
      if (!json) return;
      const imported = JSON.parse(json) as StudyDeck;
      if (imported && imported.title && Array.isArray(imported.flashcards)) {
        const newDeck: StudyDeck = {
          ...imported,
          id: `deck-shared-${Date.now()}`,
        };
        setDecks((prev) => [newDeck, ...prev]);
        setActiveDeckId(newDeck.id);
        window.history.replaceState(null, '', window.location.pathname);
      }
    } catch {
      // Ignore malformed hash
    }
  }, [setDecks]);

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) || decks[0] || null,
    [decks, activeDeckId]
  );

  const wordCount = useMemo(() => {
    const trimmed = notes.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [notes]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setParsingFile(true);
    try {
      if (file.name.toLowerCase().endsWith('.txt')) {
        const text = await file.text();
        setNotes(text.split(/\s+/).slice(0, 4000).join(' '));
        if (!title) setTitle(file.name.replace(/\.txt$/i, ''));
      } else if (file.name.toLowerCase().endsWith('.pdf')) {
        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        const maxPages = Math.min(pdf.numPages, 25);
        let extracted = '';
        for (let p = 1; p <= maxPages; p++) {
          const page = await pdf.getPage(p);
          const content = await page.getTextContent();
          const line = content.items
            .map((it) => ('str' in it ? it.str : ''))
            .join(' ');
          extracted += `${line}\n`;
          if (extracted.split(/\s+/).length >= 4000) break;
        }
        const clipped = extracted.trim().split(/\s+/).slice(0, 4000).join(' ');
        if (!clipped) {
          throw new Error('No selectable text found in this PDF (scanned image PDFs need OCR first).');
        }
        setNotes(clipped);
        if (!title) setTitle(file.name.replace(/\.pdf$/i, ''));
      } else {
        throw new Error('Please upload a .txt or .pdf file.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse file.');
    } finally {
      setParsingFile(false);
      e.target.value = '';
    }
  };

  const handleGenerateDeck = async () => {
    if (notes.trim().length < 40) {
      setError('Please paste at least 40 characters of notes or upload a .txt / .pdf file.');
      return;
    }
    setGenerating(true);
    setStatusMessage('Generating your paper...');
    setError(null);
    try {
      const res = await apiPost<{
        deck: {
          deckTitle: string;
          flashcards: Array<{ id: string; front: string; back: string; hint?: string }>;
          mcqs: StudyDeck['mcqs'];
        };
        quota?: AiQuotaInfo;
      }>(
        '/api/ai/notes-to-quiz',
        {
          notes,
          difficulty,
          medium: profile.medium,
          title: title.trim() || 'Study Notes Deck',
        },
        { onStatusChange: (msg) => setStatusMessage(msg) }
      );

      if (res.quota) setQuota(res.quota);

      const created: StudyDeck = {
        id: `deck-${Date.now()}`,
        title: title.trim() || res.deck.deckTitle || 'Study Deck',
        difficulty,
        createdAt: new Date().toISOString(),
        flashcards: (res.deck.flashcards || []).map((c, idx) => ({
          id: c.id || `fc-${idx}`,
          front: c.front,
          back: c.back,
          hint: c.hint,
          box: 1,
        })),
        mcqs: res.deck.mcqs || [],
      };

      setDecks((prev) => [created, ...prev]);
      setActiveDeckId(created.id);
      setCardIndex(0);
      setFlipped(false);
      setQuizAnswers({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate deck.');
    } finally {
      setGenerating(false);
      setStatusMessage(null);
    }
  };

  const handleSpacedRep = (card: FlashcardItem, knewIt: boolean) => {
    if (!activeDeck) return;
    setDecks((prev) =>
      prev.map((d) => {
        if (d.id !== activeDeck.id) return d;
        const remaining = d.flashcards.filter((c) => c.id !== card.id);
        const updatedCard: FlashcardItem = {
          ...card,
          box: knewIt ? Math.min(3, card.box + 1) : 1,
        };
        // If needs practice, re-insert soon; if mastered, push to end
        const nextCards = knewIt
          ? [...remaining, updatedCard]
          : [
              ...remaining.slice(0, Math.min(2, remaining.length)),
              updatedCard,
              ...remaining.slice(Math.min(2, remaining.length)),
            ];
        return { ...d, flashcards: nextCards };
      })
    );
    setFlipped(false);
    setCardIndex((prev) =>
      activeDeck.flashcards.length > 0 ? prev % activeDeck.flashcards.length : 0
    );
  };

  const handleAnswerQuiz = (mcqId: string, optIdx: number) => {
    if (!activeDeck || quizAnswers[mcqId] !== undefined) return;
    setQuizAnswers((prev) => ({ ...prev, [mcqId]: optIdx }));
    const q = activeDeck.mcqs.find((m) => m.id === mcqId);
    if (q && optIdx !== q.correctOptionIndex) {
      logMistake({
        id: `quiz-mistake-${q.question.slice(0, 40)}`,
        subject: activeDeck.title,
        chapter: 'Notes Quiz',
        type: 'mcq',
        marks: 1,
        question: q.question,
        options: q.options,
        correctOptionIndex: q.correctOptionIndex,
        previousAnswer: q.options[optIdx] || `Option ${optIdx + 1}`,
        correctStepOrAnswer: `${q.options[q.correctOptionIndex]}\n\n${q.explanation}`,
      });
    }
  };

  const handleShareDeck = async () => {
    if (!activeDeck) return;
    const compressed = LZString.compressToEncodedURIComponent(JSON.stringify(activeDeck));
    const shareUrl = `${window.location.origin}/quiz-maker#deck=${compressed}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2500);
    } catch {
      window.location.hash = `deck=${compressed}`;
    }
  };

  const currentCard = activeDeck?.flashcards[cardIndex] || activeDeck?.flashcards[0] || null;
  const quizScore = activeDeck
    ? activeDeck.mcqs.filter((m) => quizAnswers[m.id] === m.correctOptionIndex).length
    : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="no-print mb-6">
        <p className="text-xs font-medium text-[var(--accent)] mb-1">
          Notes-to-Active-Recall · KaTeX Supported
        </p>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Instant Notes-to-Flashcard & Quiz Maker
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-3xl">
          Paste class notes or upload a .txt / .pdf chapter (up to 4,000 words) to generate 3D spaced-repetition flashcards and 4-option MCQs.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Input Panel */}
        <section className="no-print lg:col-span-5 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--text-primary)]">1. Source Notes</h2>
            <span className="text-xs font-mono-nums text-[var(--text-muted)]">
              {wordCount} / 4,000 words
            </span>
          </div>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Deck title (e.g. Thermodynamics Chapter 12)"
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer">
              {parsingFile ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4 text-[var(--accent)]" />}
              <span>{parsingFile ? 'Reading file...' : 'Upload .txt / .pdf'}</span>
              <input
                type="file"
                accept=".txt,.pdf"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
              {(['Easy', 'Medium', 'Hard'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDifficulty(lvl)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    difficulty === lvl
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={9}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Paste textbook paragraphs, lecture notes, derivations, or formulas here..."
            className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
          />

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

          <button
            type="button"
            onClick={handleGenerateDeck}
            disabled={generating}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer min-h-[44px]"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>Generate Flashcards & Quiz</span>
          </button>

          {/* Saved Local Decks */}
          {decks.length > 0 && (
            <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
              <div className="text-xs font-semibold text-[var(--text-muted)]">
                Saved Decks ({decks.length})
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {decks.map((d) => (
                  <div
                    key={d.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                      activeDeck?.id === d.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDeckId(d.id);
                        setCardIndex(0);
                        setFlipped(false);
                        setQuizAnswers({});
                      }}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="font-semibold text-[var(--text-primary)] truncate">{d.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {d.difficulty} · {d.flashcards.length} cards · {d.mcqs.length} MCQs
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDecks((prev) => prev.filter((item) => item.id !== d.id))}
                      aria-label="Delete deck"
                      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--status-bad)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right: Flashcard & Quiz Workspace */}
        <section className="lg:col-span-7 space-y-5">
          {!activeDeck ? (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center flex flex-col items-center">
              <OwlMascot mood="calm" size={88} />
              <h2 className="mt-4 text-lg font-bold text-[var(--text-primary)]">Turn notes into active recall</h2>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-md">
                Paste a chapter or upload a PDF on the left to build your first interactive flashcard deck and self-test quiz.
              </p>
            </div>
          ) : (
            <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
              <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
                <div>
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">{activeDeck.title}</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    {activeDeck.difficulty} · {activeDeck.flashcards.length} Flashcards · {activeDeck.mcqs.length} MCQs
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)]">
                    <button
                      type="button"
                      onClick={() => setViewMode('flashcards')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        viewMode === 'flashcards'
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Flashcards
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('quiz')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        viewMode === 'quiz'
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Quiz Mode
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleShareDeck}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>{shareCopied ? 'Link Copied!' : 'Share URL'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>

              {/* FLASHCARD MODE (3D Flip + Spaced Repetition) */}
              {viewMode === 'flashcards' && currentCard && (
                <div className="no-print space-y-4">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5" />
                      Card {cardIndex + 1} of {activeDeck.flashcards.length}
                    </span>
                    <span className="font-mono-nums">Mastery Box {currentCard.box}/3</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setFlipped((f) => !f)}
                    className="w-full perspective-1000 block text-left cursor-pointer"
                  >
                    <div
                      className={`relative min-h-[250px] w-full transition-transform duration-500 preserve-3d ${
                        flipped ? 'rotate-y-180' : ''
                      }`}
                    >
                      {/* Front */}
                      <div className="backface-hidden rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-6 sm:p-8 min-h-[250px] flex flex-col justify-between">
                        <div className="text-xs font-semibold text-[var(--accent)]">Question / Concept</div>
                        <div className="text-base sm:text-lg font-semibold text-[var(--text-primary)] my-4">
                          <MathText text={currentCard.front} />
                        </div>
                        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                          <span>
                            {currentCard.hint ? (
                              <>
                                Hint: <MathText text={currentCard.hint} />
                              </>
                            ) : (
                              'Tap card to reveal answer'
                            )}
                          </span>
                          <RotateCw className="w-4 h-4" />
                        </div>
                      </div>

                      {/* Back */}
                      <div className="backface-hidden rotate-y-180 absolute inset-0 rounded-3xl border border-[var(--accent)] bg-[var(--bg-elevated)] p-6 sm:p-8 min-h-[250px] flex flex-col justify-between overflow-y-auto">
                        <div className="text-xs font-semibold text-[var(--status-ok)]">Answer</div>
                        <div className="text-sm sm:text-base text-[var(--text-primary)] my-4">
                          <MathText text={currentCard.back} />
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">Tap to flip back</div>
                      </div>
                    </div>
                  </button>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleSpacedRep(currentCard, false)}
                      className="rounded-xl border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 px-4 py-3 text-xs font-bold text-[var(--status-warn)] hover:bg-[var(--status-warn)]/20 cursor-pointer min-h-[44px]"
                    >
                      Need Practice (Re-queue Soon)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSpacedRep(currentCard, true)}
                      className="rounded-xl bg-[var(--accent)] px-4 py-3 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] cursor-pointer min-h-[44px]"
                    >
                      Got It (Advance Box)
                    </button>
                  </div>
                </div>
              )}

              {/* QUIZ MODE */}
              {viewMode === 'quiz' && (
                <div className="no-print space-y-4">
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>Wrong answers save automatically to Mistake Vault</span>
                    <span className="font-mono-nums font-bold text-[var(--text-primary)]">
                      Score: {quizScore}/{activeDeck.mcqs.length}
                    </span>
                  </div>

                  {activeDeck.mcqs.map((q, idx) => {
                    const selected = quizAnswers[q.id];
                    return (
                      <div
                        key={q.id}
                        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 sm:p-5 space-y-3"
                      >
                        <div className="text-sm font-semibold text-[var(--text-primary)]">
                          <span className="font-mono-nums text-[var(--accent)] mr-2">Q{idx + 1}.</span>
                          <MathText text={q.question} />
                        </div>
                        <div className="space-y-2">
                          {q.options.map((opt, oIdx) => {
                            const answered = selected !== undefined;
                            const isChosen = selected === oIdx;
                            const isCorrect = q.correctOptionIndex === oIdx;
                            let cls =
                              'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]';
                            if (answered) {
                              if (isCorrect) cls = 'border-[var(--status-ok)] bg-[var(--status-ok)]/15';
                              else if (isChosen) cls = 'border-[var(--status-bad)] bg-[var(--status-bad)]/15';
                            }
                            return (
                              <button
                                key={oIdx}
                                type="button"
                                disabled={answered}
                                onClick={() => handleAnswerQuiz(q.id, oIdx)}
                                className={`w-full text-left rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${cls}`}
                              >
                                <span>
                                  <strong className="font-mono-nums mr-2">{String.fromCharCode(65 + oIdx)}.</strong>
                                  <MathText text={opt} />
                                </span>
                                {answered && isCorrect && <CheckCircle2 className="w-4 h-4 text-[var(--status-ok)] shrink-0" />}
                                {answered && isChosen && !isCorrect && <XCircle className="w-4 h-4 text-[var(--status-bad)] shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                        {selected !== undefined && (
                          <div className="text-xs text-[var(--text-secondary)] pt-2 border-t border-[var(--border-hairline)]">
                            <strong>Explanation: </strong>
                            <MathText text={q.explanation} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Print-Ready Complete Deck Sheet */}
              <div className="hidden print:block space-y-4">
                <h2 className="text-xl font-bold">NightOwl Study Deck: {activeDeck.title}</h2>
                {activeDeck.flashcards.map((fc, i) => (
                  <div key={fc.id} className="print-card rounded-xl p-3 border">
                    <div className="font-bold text-sm">
                      Card {i + 1}: <MathText text={fc.front} />
                    </div>
                    <div className="text-sm mt-1">
                      <MathText text={fc.back} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="mt-8">
        <AdSlot slotLabel="Quiz Maker Sponsor" />
      </div>
      <SeoFaq faqs={QUIZ_FAQS} />
    </div>
  );
};
