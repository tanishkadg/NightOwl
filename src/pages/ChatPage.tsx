import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { t } from '../lib/i18n';
import { usePageSeo } from '../lib/seo';
import { MathText } from '../components/MathText';
import { OwlMascot } from '../components/OwlMascot';
import { ReportMistakeButton } from '../components/ReportMistakeButton';

function formatRoomDate(iso: string, lang: 'en' | 'hinglish'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return lang === 'hinglish' ? 'Aaj' : 'Today';
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return lang === 'hinglish' ? 'Kal' : 'Yesterday';
  }
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const ChatPage: React.FC = () => {
  const {
    profile,
    setProfile,
    prefs,
    chatSessions,
    activeChatSessionId,
    activeChatSession,
    chatMessages,
    chatDetailMode,
    setChatDetailMode,
    chatLoading,
    chatError,
    sendChatMessage,
    createNewChatSession,
    selectChatSession,
    renameChatSession,
    deleteChatSession,
    deleteChatMessage,
  } = useStudy();
  const copy = t(prefs.uiLanguage);
  const ch = copy.chat;

  usePageSeo({
    title: 'Chat with NightOwl AI Study Buddy | NightOwl',
    description:
      'Chat anytime with NightOwl, your witty backbencher topper-buddy for simple concept explanations, KaTeX math & accounts help, and saved study chat rooms.',
  });

  const [input, setInput] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(profile.studentName || '');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [renamingRoomId, setRenamingRoomId] = useState<string | null>(null);
  const [draftRoomTitle, setDraftRoomTitle] = useState('');
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const displayName = (profile.studentName || '').trim() || 'Bro / Dost';

  useEffect(() => {
    setDraftName(profile.studentName || '');
  }, [profile.studentName]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatLoading, activeChatSessionId]);

  const saveName = () => {
    setProfile((p) => ({ ...p, studentName: draftName.trim() }));
    setEditingName(false);
  };

  const startRenameRoom = (id: string, currentTitle: string) => {
    setRenamingRoomId(id);
    setDraftRoomTitle(currentTitle);
  };

  const commitRenameRoom = () => {
    if (renamingRoomId && draftRoomTitle.trim()) {
      renameChatSession(renamingRoomId, draftRoomTitle.trim());
    }
    setRenamingRoomId(null);
    setDraftRoomTitle('');
  };

  const handleSend = (customText?: string) => {
    const raw = (customText ?? input).trim();
    if (!raw || chatLoading) return;
    if (!customText) setInput('');
    void sendChatMessage(raw);
  };

  const handleNewChat = () => {
    createNewChatSession();
    setMobileDrawerOpen(false);
  };

  const handleSelectRoom = (id: string) => {
    selectChatSession(id);
    setMobileDrawerOpen(false);
  };

  const renderRoomsList = (compactMobile = false) => (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-3 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
        <span className="text-xs font-bold text-[var(--text-primary)] truncate">
          {ch.historyTitle}
        </span>
        <button
          type="button"
          onClick={handleNewChat}
          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{ch.newChatBtn}</span>
        </button>
      </div>

      <div
        className={`flex-1 overflow-y-auto p-2 space-y-1 ${
          compactMobile ? 'max-h-56' : ''
        }`}
      >
        {chatSessions.length === 0 ? (
          <p className="px-2.5 py-4 text-xs text-[var(--text-muted)] leading-relaxed">
            {ch.historyEmpty}
          </p>
        ) : (
          chatSessions.map((room) => {
            const isActive = room.id === activeChatSessionId;
            const isRenaming = renamingRoomId === room.id;
            const dateText = formatRoomDate(room.updatedAt || room.createdAt, prefs.uiLanguage);

            return (
              <div
                key={room.id}
                className={`group rounded-xl border transition-colors ${
                  isActive
                    ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)]'
                    : 'border-transparent hover:bg-[var(--bg-canvas)]/70'
                }`}
              >
                {isRenaming ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      commitRenameRoom();
                    }}
                    className="p-2 flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      autoFocus
                      maxLength={60}
                      value={draftRoomTitle}
                      onChange={(e) => setDraftRoomTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setRenamingRoomId(null);
                        }
                      }}
                      aria-label={ch.renameLabel}
                      className="flex-1 min-w-0 rounded-lg border border-[var(--accent)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Save title"
                      className="p-1 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] cursor-pointer shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingRoomId(null)}
                      aria-label="Cancel rename"
                      className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-1.5 px-2.5 py-2">
                    <button
                      type="button"
                      onClick={() => handleSelectRoom(room.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <MessageSquare
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                          }`}
                        />
                        <span
                          className={`text-xs font-semibold truncate ${
                            isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {room.title}
                        </span>
                      </div>
                      <div className="pl-5 mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums truncate">
                        {dateText} · {room.messages.length} msgs
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0 opacity-85 lg:opacity-0 lg:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => startRenameRoom(room.id, room.title)}
                        aria-label={ch.renameLabel}
                        title={ch.renameLabel}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface)] cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteChatSession(room.id)}
                        aria-label={ch.deleteRoomLabel}
                        title={ch.deleteRoomLabel}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--status-bad)] hover:bg-[var(--bg-surface)] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="flex-1 min-h-0 flex w-full max-w-7xl mx-auto lg:border-x border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
      {/* Desktop Collapsible Saved Rooms Sidebar */}
      {sidebarOpen && (
        <aside
          aria-label={ch.historyTitle}
          className="hidden lg:flex lg:w-72 shrink-0 flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-subtle)] min-h-0"
        >
          {renderRoomsList(false)}
        </aside>
      )}

      {/* Main Full-Height Conversation Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Slim Top Bar: Saved Chats, + New Chat, Room Title, Name Pill, Short/Detailed Toggle */}
        <div className="px-3 sm:px-4 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            {/* Desktop Sidebar Toggle */}
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label={sidebarOpen ? ch.hideRoomsBtn : ch.showRoomsBtn}
              title={sidebarOpen ? ch.hideRoomsBtn : ch.showRoomsBtn}
              className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer shrink-0 whitespace-nowrap"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="w-3.5 h-3.5" />
              ) : (
                <PanelLeftOpen className="w-3.5 h-3.5 text-[var(--accent)]" />
              )}
              <span>{ch.showRoomsBtn}</span>
            </button>

            {/* Mobile Top Drawer Toggle */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen((v) => !v)}
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer shrink-0 whitespace-nowrap min-h-[36px]"
            >
              <History className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span className="tabular-nums">
                {ch.showRoomsBtn} ({chatSessions.length})
              </span>
              {mobileDrawerOpen ? (
                <ChevronUp className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              )}
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px]"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>{ch.newChatBtn}</span>
            </button>

            {/* Active Room Title */}
            <div className="hidden sm:flex items-center gap-1 min-w-0 pl-1">
              <span className="text-xs font-bold text-[var(--text-primary)] truncate max-w-[200px]">
                {activeChatSession ? activeChatSession.title : ch.newRoomTitle}
              </span>
              {activeChatSession && (
                <button
                  type="button"
                  onClick={() => {
                    if (!sidebarOpen) setSidebarOpen(true);
                    startRenameRoom(activeChatSession.id, activeChatSession.title);
                  }}
                  aria-label={ch.renameLabel}
                  title={ch.renameLabel}
                  className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer shrink-0"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Editable Name Pill */}
            {editingName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveName();
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--accent)] bg-[var(--bg-surface)] px-2 py-1 min-h-[34px]"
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
                  className="w-24 sm:w-32 bg-transparent text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Save nickname"
                  className="inline-flex items-center justify-center rounded-md bg-[var(--accent)] p-1 text-[var(--accent-fg)] cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setEditingName(true)}
                title="Edit your nickname"
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer min-h-[34px] whitespace-nowrap shrink-0"
              >
                <span className="hidden md:inline text-[var(--text-muted)]">{ch.namePillLabel}</span>
                <span className="text-[var(--accent)] max-w-[90px] truncate">{displayName}</span>
                <Pencil className="w-3 h-3 text-[var(--text-muted)]" />
              </button>
            )}

            {/* Short / Detailed Toggle */}
            <div
              role="group"
              aria-label="Reply detail mode"
              className="inline-flex items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5 text-[11px] font-semibold shrink-0"
            >
              <button
                type="button"
                onClick={() => setChatDetailMode('short')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  chatDetailMode === 'short'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {ch.shortModeLabel}
              </button>
              <button
                type="button"
                onClick={() => setChatDetailMode('detailed')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  chatDetailMode === 'detailed'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {ch.detailedModeLabel}
              </button>
            </div>

            {activeChatSession && (
              <button
                type="button"
                onClick={() => deleteChatSession(activeChatSession.id)}
                title={ch.deleteRoomLabel}
                aria-label={ch.deleteRoomLabel}
                className="inline-flex items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 text-[var(--text-muted)] hover:text-[var(--status-bad)] transition-colors cursor-pointer shrink-0 min-h-[34px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Mobile Collapsible Top Drawer */}
        {mobileDrawerOpen && (
          <div className="lg:hidden border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] shrink-0">
            {renderRoomsList(true)}
          </div>
        )}

        {/* Messages Scroll Area */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6">
          <div className="max-w-3xl mx-auto space-y-4">
            {chatMessages.length === 0 && (
              <div className="py-10 sm:py-16 flex flex-col items-center text-center space-y-4 max-w-lg mx-auto">
                <OwlMascot mood="calm" size={84} />
                <div className="space-y-1">
                  <h1 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                    {ch.title}
                  </h1>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {ch.emptyGreeting}
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {ch.starters.map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      onClick={() => handleSend(starter)}
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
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
                      .find((m) => m.role === 'user')?.content || 'Chat Doubt'
                  : '';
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
                      className="mt-2 p-1.5 rounded-lg text-[var(--text-muted)] opacity-70 sm:opacity-35 sm:group-hover:opacity-100 hover:text-[var(--status-bad)] hover:bg-[var(--bg-canvas)] transition-opacity cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <div
                    className={`max-w-[85%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm space-y-2.5 ${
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
                        <div className="pt-1 flex justify-end">
                          <ReportMistakeButton
                            source="Chat with NightOwl"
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
                      className="mt-2 p-1.5 rounded-lg text-[var(--text-muted)] opacity-70 sm:opacity-35 sm:group-hover:opacity-100 hover:text-[var(--status-bad)] hover:bg-[var(--bg-canvas)] transition-opacity cursor-pointer shrink-0"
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
        </div>

        {/* Pinned Composer Bar */}
        <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 sm:px-6 py-2.5 sm:py-3 shrink-0">
          <div className="max-w-3xl mx-auto space-y-2">
            {chatMessages.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {ch.starters.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => handleSend(starter)}
                    disabled={chatLoading}
                    className="whitespace-nowrap shrink-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] cursor-pointer"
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
                onFocus={() => {
                  window.setTimeout(() => {
                    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
                  }, 250);
                }}
                placeholder={ch.placeholder}
                className="flex-1 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent)] min-h-[44px]"
              />
              <button
                type="submit"
                disabled={chatLoading || !input.trim()}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors cursor-pointer shrink-0 min-h-[44px] whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>{ch.sendBtn}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
