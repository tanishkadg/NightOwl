import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Check, CheckCircle2, Loader2, Maximize2, MessageCircle, Pencil, Plus, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { t } from '../lib/i18n';
import { MathText } from './MathText';
import { ReportMistakeButton } from './ReportMistakeButton';

export const FloatingOwlChat: React.FC = () => {
  const location = useLocation();
  const {
    profile,
    setProfile,
    prefs,
    chatMessages,
    chatLoading,
    chatError,
    sendChatMessage,
    createNewChatSession,
    deleteChatMessage,
    clearChatHistory,
  } = useStudy();
  const copy = t(prefs.uiLanguage);
  const ch = copy.chat;

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(profile.studentName || '');
  const endRef = useRef<HTMLDivElement>(null);

  const displayName = (profile.studentName || '').trim() || 'Bro / Dost';

  useEffect(() => {
    setDraftName(profile.studentName || '');
  }, [profile.studentName]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, chatMessages, chatLoading]);

  // Hide floating bubble when already on the full /chat page
  if (location.pathname === '/chat' || location.pathname.startsWith('/chat/')) {
    return null;
  }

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
    <div className="no-print fixed bottom-18 md:bottom-5 right-4 z-40 flex flex-col items-end gap-3">
      {open && (
        <div
          role="dialog"
          aria-label="Chat with NightOwl"
          className="w-[calc(100vw-2rem)] sm:w-96 rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[72vh]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/nightowl-emblem.png"
                alt="NightOwl mascot"
                className="w-8 h-8 rounded-xl border border-[var(--border-hairline)] bg-[#0d162a] object-cover shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                  {ch.title}
                </div>
                {editingName ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveName();
                    }}
                    className="flex items-center gap-1 mt-0.5"
                  >
                    <input
                      type="text"
                      autoFocus
                      maxLength={40}
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      onBlur={saveName}
                      placeholder={ch.namePlaceholder}
                      className="w-28 rounded border border-[var(--accent)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-primary)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Save nickname"
                      className="text-[var(--accent)] cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditingName(true)}
                    className="inline-flex items-center gap-1 text-[10px] text-[var(--accent)] hover:underline cursor-pointer truncate max-w-full"
                  >
                    <span className="truncate">
                      {ch.namePillLabel} {displayName}
                    </span>
                    <Pencil className="w-2.5 h-2.5 shrink-0" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {chatMessages.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={createNewChatSession}
                    aria-label={ch.newChatBtn}
                    title={ch.newChatBtn}
                    className="p-1.5 rounded-xl text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={clearChatHistory}
                    aria-label={ch.deleteRoomLabel}
                    title={ch.deleteRoomLabel}
                    className="p-1.5 rounded-xl text-[var(--text-muted)] hover:text-[var(--status-bad)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <Link
                to="/chat"
                onClick={() => setOpen(false)}
                aria-label="Open full screen chat"
                title="Open full chat page"
                className="p-1.5 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close NightOwl chat"
                className="p-1.5 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-[240px]">
            {chatMessages.length === 0 && (
              <div className="space-y-3 py-2">
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {prefs.uiLanguage === 'hinglish' ? `Oye ${displayName}! ` : `Hey ${displayName}! `}
                  {ch.emptyGreeting}
                </p>
                <div className="flex flex-col gap-1.5">
                  {ch.starters.map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      onClick={() => handleSend(starter)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] cursor-pointer text-left"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      <span>{starter}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {chatMessages.map((msg, msgIdx) => {
              const isUser = msg.role === 'user';
              const prevQuestion =
                !isUser
                  ? [...chatMessages.slice(0, msgIdx)]
                      .reverse()
                      .find((m) => m.role === 'user')?.content || 'Floating Chat Doubt'
                  : '';
              return (
                <div
                  key={msg.id}
                  className={`group flex items-start gap-1.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {isUser && (
                    <button
                      type="button"
                      onClick={() => deleteChatMessage(msg.id)}
                      aria-label={ch.deleteMsgLabel}
                      title={ch.deleteMsgLabel}
                      className="mt-1.5 p-1 rounded-lg text-[var(--text-muted)] opacity-70 sm:opacity-35 sm:group-hover:opacity-100 hover:text-[var(--status-bad)] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}

                  <div
                    className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1.5 ${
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
                          <div className="flex items-center gap-1 text-[10px] font-semibold text-[var(--status-ok)]">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{ch.verifiedBadge}</span>
                          </div>
                        )}
                        <div className="pt-0.5 flex justify-end">
                          <ReportMistakeButton
                            source="Floating Owl Chat"
                            question={prevQuestion}
                            answer={msg.content}
                          />
                        </div>
                      </>
                    )}
                  </div>

                  {!isUser && (
                    <button
                      type="button"
                      onClick={() => deleteChatMessage(msg.id)}
                      aria-label={ch.deleteMsgLabel}
                      title={ch.deleteMsgLabel}
                      className="mt-1.5 p-1 rounded-lg text-[var(--text-muted)] opacity-70 sm:opacity-35 sm:group-hover:opacity-100 hover:text-[var(--status-bad)] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}

            {chatLoading && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
                  <span>{ch.thinkingMsg}</span>
                </div>
              </div>
            )}

            {chatError && (
              <div className="rounded-xl border border-[var(--status-bad)]/40 bg-[var(--status-bad)]/10 px-3 py-2 text-[11px] text-[var(--status-bad)]">
                {chatError}
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Quick Starters + Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={ch.placeholder}
              className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={chatLoading || !input.trim()}
              aria-label="Send message"
              className="inline-flex items-center justify-center rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Floating NightOwl Mascot Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? 'Close NightOwl Study Buddy chat' : 'Open Chat with NightOwl'}
        className="group inline-flex items-center gap-2.5 rounded-2xl border border-[var(--accent)]/60 bg-[var(--bg-surface)] pl-2 pr-3.5 py-2 shadow-2xl hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)] transition-all cursor-pointer"
      >
        <span className="w-9 h-9 rounded-xl overflow-hidden border border-[var(--border-hairline)] bg-[#0d162a] shrink-0 flex items-center justify-center">
          <img
            src="/nightowl-emblem.png"
            alt="NightOwl mascot"
            className="w-full h-full object-cover"
          />
        </span>
        <span className="text-xs font-bold text-[var(--text-primary)] hidden sm:inline">
          {open ? 'Hide Owl' : 'Chat with Owl'}
        </span>
        <MessageCircle className="w-4 h-4 text-[var(--accent)] sm:hidden" />
      </button>
    </div>
  );
};
