import React, { useState } from 'react';
import { CheckCircle2, Loader2, MessageSquareHeart, Trash2, X } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { t } from '../lib/i18n';

const WEB3FORMS_ENDPOINT = 'https://api.web3forms.com/submit';
const WEB3FORMS_ACCESS_KEY = '87be1e5c-b6ec-4e38-ae6b-526b73d74264';

export const FeedbackModal: React.FC = () => {
  const {
    profile,
    prefs,
    feedbackModalOpen,
    setFeedbackModalOpen,
    feedbackEntries,
    addFeedback,
    deleteFeedback,
  } = useStudy();

  const copy = t(prefs.uiLanguage);
  const fb = copy.feedback;

  const [rating, setRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState(false);

  if (!feedbackModalOpen) return null;

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const chosenRating = fb.ratings.find((r) => r.value === rating) || fb.ratings[4];
    const ratingText = `${chosenRating.emoji} ${chosenRating.label}`;
    const cleanMessage = message.trim() || ratingText;
    const classBoard = `${profile.classYear} ${profile.stream} · ${profile.board} (${profile.medium})`;

    setSubmitting(true);

    // Always keep localStorage save
    addFeedback({
      rating,
      ratingLabel: ratingText,
      tags: selectedTags,
      message: cleanMessage,
      uiLanguage: prefs.uiLanguage,
    });

    try {
      await fetch(WEB3FORMS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          access_key: WEB3FORMS_ACCESS_KEY,
          subject: 'New NightOwl Student Feedback',
          from_name: 'NightOwl App',
          rating: `${chosenRating.value}/5 (${ratingText})`,
          tag: selectedTags.length > 0 ? selectedTags.join(', ') : 'None',
          message: cleanMessage,
          class_board: classBoard,
        }),
      });
    } catch {
      // Offline or blocked: localStorage save still succeeded
    } finally {
      setSubmitting(false);
      setMessage('');
      setSelectedTags([]);
      setSubmittedNotice(true);
      window.setTimeout(() => setSubmittedNotice(false), 3500);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={fb.modalTitle}
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => setFeedbackModalOpen(false)}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl max-h-[90vh] overflow-y-auto space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2.5">
            <MessageSquareHeart className="w-5 h-5 text-[var(--accent)]" />
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">{fb.modalTitle}</h2>
              <p className="text-[11px] text-[var(--text-muted)]">{fb.modalSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackModalOpen(false)}
            aria-label="Close feedback modal"
            className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {/* Emoji Ratings */}
          <div>
            <p className="text-xs font-semibold text-[var(--text-muted)] mb-2">{fb.ratingPrompt}</p>
            <div className="grid grid-cols-5 gap-2">
              {fb.ratings.map((item) => {
                const active = rating === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setRating(item.value)}
                    aria-pressed={active}
                    className={`rounded-2xl border py-2.5 px-1 flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <span className="text-xl leading-none" aria-hidden="true">
                      {item.emoji}
                    </span>
                    <span className="text-[11px] font-semibold truncate max-w-full">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selectable Tags */}
          <div>
            <p className="text-xs font-semibold text-[var(--text-muted)] mb-2">{fb.tagsPrompt}</p>
            <div className="flex flex-wrap gap-1.5">
              {fb.tags.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    aria-pressed={active}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Message Box */}
          <label className="block">
            <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1.5">
              {fb.messageLabel}
            </span>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={fb.messagePlaceholder}
              className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
            />
          </label>

          {submittedNotice && (
            <div className="rounded-xl border border-[var(--status-ok)]/40 bg-[var(--status-ok)]/10 px-3.5 py-2.5 text-xs font-semibold text-[var(--status-ok)] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{fb.savedSuccess}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-3 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer min-h-[44px]"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{fb.submitBtn}</span>
          </button>
        </form>

        {/* Locally Saved History */}
        {feedbackEntries.length > 0 && (
          <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {fb.historyTitle} ({feedbackEntries.length})
            </div>
            <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
              {feedbackEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--text-primary)]">{entry.ratingLabel}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono-nums text-[var(--text-muted)]">
                        {new Date(entry.createdAt).toLocaleDateString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteFeedback(entry.id)}
                        aria-label="Delete feedback entry"
                        className="text-[var(--text-muted)] hover:text-[var(--status-bad)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {entry.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {entry.tags.map((tg) => (
                        <span
                          key={tg}
                          className="rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                        >
                          {tg}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-[var(--text-secondary)] leading-relaxed">{entry.message}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
