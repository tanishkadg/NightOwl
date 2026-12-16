import React, { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Loader2, Pencil, Send, Sparkles, Trash2 } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { t } from '../lib/i18n';
import { usePageSeo } from '../lib/seo';
import { MathText } from '../components/MathText';
import { OwlMascot } from '../components/OwlMascot';
import { AdSlot } from '../components/AdSlot';

export const ChatPage: React.FC = () => {
  const {
    profile,
    setProfile,
    prefs,
    activeSubjects,
    chatMessages,
    chatLoading,
    chatError,
    sendChatMessage,
    deleteChatMessage,
    clearChatHistory,
  } = useStudy();
  const copy = t(prefs.uiLanguage);
  const ch = copy.chat;

  usePageSeo({
    title: 'Chat with NightOwl AI Study Buddy | NightOwl',
    description:
      'Chat anytime with NightOwl, your witty backbencher topper-buddy for simple concept explanations, KaTeX math & accounts help, and 5-minute revision summaries.',
  });

  const [input, setInput] = useState('');
  const [selectedSubjectHint, setSelectedSubjectHint] = useState(activeSubjects[0] || '');
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(profile.studentName || '');
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const displayName = (profile.studentName || '').trim() || 'Bro / Dost';

  useEffect(() => {
    setDraftName(profile.studentName || '');
  }, [profile.studentName]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatLoading]);

  const saveName = () => {
    setProfile((p) => ({ ...p, studentName: draftName.trim() }));
    setEditingName(false);
  };

  const handleSend = (customText?: string) => {
    const raw = (customText ?? input).trim();
    if (!raw || chatLoading) return;
    if (!customText) setInput('');
    void sendChatMessage(raw);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-[var(--accent)]">{ch.tag}</div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
            {ch.title}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] max-w-2xl">{ch.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Quick Editable Name Pill */}
          {editingName ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveName();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent)] bg-[var(--bg-surface)] px-2.5 py-1.5"
            >
              <input
                type="text"
                autoFocus
                maxLength={40}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={saveName}
                placeholder={ch.namePlaceholder}
                aria-label="Your Name or Nickname"
                className="w-36 sm:w-44 bg-transparent text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Save nickname"
                className="inline-flex items-center justify-center rounded-lg bg-[var(--accent)] p-1 text-[var(--accent-fg)] cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              title="Edit your nickname"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer"
            >
              <span className="text-[var(--text-muted)]">{ch.namePillLabel}</span>
              <span className="text-[var(--accent)]">{displayName}</span>
              <Pencil className="w-3 h-3 text-[var(--text-muted)]" />
            </button>
          )}

          {chatMessages.length > 0 && (
            <button
              type="button"
              onClick={clearChatHistory}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--status-bad)] cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{ch.clearBtn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Subject Context Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-[var(--text-muted)]">
          {profile.classYear} {profile.stream}:
        </span>
        {activeSubjects.map((subj) => (
          <button
            key={subj}
            type="button"
            onClick={() => {
              setSelectedSubjectHint(subj);
              setInput((prev) => (prev ? prev : `${subj}: `));
            }}
            className={`px-3 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              selectedSubjectHint === subj
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {subj}
          </button>
        ))}
      </div>

      {/* Main Chat Container */}
      <section className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden flex flex-col min-h-[520px] max-h-[70vh]">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* Welcome / Empty State */}
          {chatMessages.length === 0 && (
            <div className="py-8 flex flex-col items-center text-center space-y-4 max-w-lg mx-auto">
              <OwlMascot mood="calm" size={84} />
              <p className="text-sm text-[var(--text-primary)] font-medium leading-relaxed">
                {prefs.uiLanguage === 'hinglish' ? `Oye ${displayName}! ` : `Hey ${displayName}! `}
                {ch.emptyGreeting}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {ch.starters.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() =>
                      handleSend(
                        selectedSubjectHint ? `${starter} (${selectedSubjectHint})` : starter
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>{starter}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Message List */}
          {chatMessages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`group flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <img
                    src="/nightowl-emblem.png"
                    alt="NightOwl"
                    className="w-8 h-8 rounded-xl border border-[var(--border-hairline)] bg-[#0d162a] object-cover shrink-0 mt-1"
                  />
                )}

                {isUser && (
                  <button
                    type="button"
                    onClick={() => deleteChatMessage(msg.id)}
                    aria-label={ch.deleteMsgLabel}
                    title={ch.deleteMsgLabel}
                    className="mt-2 p-1.5 rounded-lg text-[var(--text-muted)] opacity-70 sm:opacity-40 sm:group-hover:opacity-100 hover:text-[var(--status-bad)] hover:bg-[var(--bg-canvas)] transition-opacity cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}

                <div
                  className={`max-w-[82%] sm:max-w-[76%] rounded-2xl px-4 py-3 text-sm space-y-2 ${
                    isUser
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium'
                      : 'border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                  }`}
                >
                  {isUser ? (
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                  ) : (
                    <>
                      <MathText text={msg.content} />
                      {msg.verifiedCalculation && (
                        <div className="pt-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--status-ok)]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{ch.verifiedBadge}</span>
                        </div>
                      )}
                      {msg.followUpSuggestions && msg.followUpSuggestions.length > 0 && (
                        <div className="pt-2 flex flex-wrap gap-1.5 border-t border-[var(--border-hairline)]">
                          {msg.followUpSuggestions.map((sug, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handleSend(sug)}
                              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] cursor-pointer text-left"
                            >
                              {sug}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {!isUser && (
                  <button
                    type="button"
                    onClick={() => deleteChatMessage(msg.id)}
                    aria-label={ch.deleteMsgLabel}
                    title={ch.deleteMsgLabel}
                    className="mt-2 p-1.5 rounded-lg text-[var(--text-muted)] opacity-70 sm:opacity-40 sm:group-hover:opacity-100 hover:text-[var(--status-bad)] hover:bg-[var(--bg-canvas)] transition-opacity cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}

          {chatLoading && (
            <div className="flex items-start gap-3">
              <img
                src="/nightowl-emblem.png"
                alt="NightOwl"
                className="w-8 h-8 rounded-xl border border-[var(--border-hairline)] bg-[#0d162a] object-cover shrink-0"
              />
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-xs text-[var(--text-secondary)] flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                <span>{ch.thinkingMsg}</span>
              </div>
            </div>
          )}

          {chatError && (
            <div className="rounded-xl border border-[var(--status-bad)]/40 bg-[var(--status-bad)]/10 px-3.5 py-2.5 text-xs text-[var(--status-bad)]">
              {chatError}
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Starter Chips Bar + Input */}
        <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 sm:p-4 space-y-2.5">
          {chatMessages.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {ch.starters.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => handleSend(starter)}
                  disabled={chatLoading}
                  className="whitespace-nowrap shrink-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {starter}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={ch.placeholder}
              className="flex-1 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={chatLoading || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors cursor-pointer shrink-0 min-h-[44px]"
            >
              <Send className="w-4 h-4" />
              <span>{ch.sendBtn}</span>
            </button>
          </form>
        </div>
      </section>

      <AdSlot slotLabel="NightOwl Chat Sponsor" />
    </div>
  );
};
