import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import type { User } from '@supabase/supabase-js';
import type {
  AiQuotaInfo,
  AttendanceSubject,
  ChatDetailMode,
  CourseSubjectsConfig,
  DisplayPreferences,
  ExamPlan,
  FeedbackEntry,
  MistakeItem,
  OwlChatMessage,
  OwlChatSession,
  PomodoroStats,
  StudentProfile,
  StudyDeck,
} from '../types/nightowl';
import {
  chatWithNightOwlAi,
  fetchServerQuota,
  generateSyllabusAi,
} from '../lib/geminiClient';
import {
  buildStudyCacheKey,
  readStorage,
  readStudyCache,
  writeStorage,
  writeStudyCache,
} from '../lib/storage';
import {
  dispatchBrowserNotification,
  getNotificationPermissionState,
  maybeSendDailyFunnyNudge,
  pickNextStudyNudge,
  requestReminderPermission,
} from '../lib/notifications';
import { getCourseKey, getCoursePresetSubjects, getDefaultSelectedSubjects } from '../lib/subjects';
import { getSupabaseClient, loadStudyDataFromCloud, syncStudyDataToCloud } from '../lib/supabase';

const DEFAULT_PROFILE: StudentProfile = {
  board: 'CBSE',
  classYear: '12th',
  stream: 'Science PCM',
  medium: 'English',
  studentName: '',
};

const DEFAULT_PREFS: DisplayPreferences = {
  theme: 'navy',
  customAccent: null,
  fontScale: 'default',
  blueLightFilter: false,
  blueLightIntensity: 55,
  uiLanguage: 'en',
  funnyReminders: false,
};

const DEFAULT_POMODORO: PomodoroStats = {
  dailyLogs: {},
  totalMinutes: 0,
  bestStreak: 0,
};

const DEFAULT_ATTENDANCE: AttendanceSubject[] = [
  { id: 'att-1', name: 'Physics', attended: 22, total: 28, targetPercent: 75 },
  { id: 'att-2', name: 'Mathematics', attended: 24, total: 30, targetPercent: 75 },
  { id: 'att-3', name: 'Chemistry', attended: 18, total: 26, targetPercent: 75 },
];

interface StudyContextValue {
  profile: StudentProfile;
  setProfile: React.Dispatch<React.SetStateAction<StudentProfile>>;
  prefs: DisplayPreferences;
  setPrefs: React.Dispatch<React.SetStateAction<DisplayPreferences>>;
  quota: AiQuotaInfo;
  setQuota: React.Dispatch<React.SetStateAction<AiQuotaInfo>>;
  refreshQuota: () => Promise<void>;
  examPlans: ExamPlan[];
  setExamPlans: React.Dispatch<React.SetStateAction<ExamPlan[]>>;
  mistakeVault: MistakeItem[];
  setMistakeVault: React.Dispatch<React.SetStateAction<MistakeItem[]>>;
  logMistake: (item: Omit<MistakeItem, 'attempts' | 'lastPracticedAt' | 'mastered'>) => void;
  markMistakeMastered: (id: string, mastered: boolean) => void;
  decks: StudyDeck[];
  setDecks: React.Dispatch<React.SetStateAction<StudyDeck[]>>;
  pomodoroStats: PomodoroStats;
  setPomodoroStats: React.Dispatch<React.SetStateAction<PomodoroStats>>;
  attendanceSubjects: AttendanceSubject[];
  setAttendanceSubjects: React.Dispatch<React.SetStateAction<AttendanceSubject[]>>;
  user: User | null;
  cloudModalOpen: boolean;
  setCloudModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  displayModalOpen: boolean;
  setDisplayModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settingsTab: 'profile' | 'display';
  setSettingsTab: React.Dispatch<React.SetStateAction<'profile' | 'display'>>;
  openSettings: (tab?: 'profile' | 'display') => void;
  feedbackModalOpen: boolean;
  setFeedbackModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  feedbackEntries: FeedbackEntry[];
  addFeedback: (entry: Omit<FeedbackEntry, 'id' | 'createdAt'>) => void;
  deleteFeedback: (id: string) => void;
  notificationPermission: NotificationPermission | 'unsupported';
  toggleFunnyReminders: () => Promise<void>;
  sendTestFunnyNotification: () => Promise<void>;
  reminderToast: { title: string; body: string; nativeSent: boolean } | null;
  dismissReminderToast: () => void;
  availableSubjects: string[];
  activeSubjects: string[];
  toggleCourseSubject: (subjectName: string) => void;
  addCustomCourseSubject: (subjectName: string) => void;
  resetCourseSubjects: () => void;
  chatSessions: OwlChatSession[];
  activeChatSessionId: string | null;
  activeChatSession: OwlChatSession | null;
  chatMessages: OwlChatMessage[];
  chatDetailMode: ChatDetailMode;
  setChatDetailMode: React.Dispatch<React.SetStateAction<ChatDetailMode>>;
  chatLoading: boolean;
  chatError: string | null;
  sendChatMessage: (text: string) => Promise<void>;
  createNewChatSession: () => void;
  selectChatSession: (id: string) => void;
  renameChatSession: (id: string, title: string) => void;
  deleteChatSession: (id: string) => void;
  deleteChatMessage: (id: string) => void;
  clearChatHistory: () => void;
  syllabusSyncTick: number;
  needsWelcomeSetup: boolean;
  completeWelcomeSetup: () => void;
}

const WELCOME_DONE_KEY = 'nightowl_welcome_done_v1';

function detectNeedsWelcomeSetup(): boolean {
  try {
    const hasSavedProfile = window.localStorage.getItem('nightowl_profile') !== null;
    const welcomeDone = window.localStorage.getItem(WELCOME_DONE_KEY) === '1';
    return !hasSavedProfile && !welcomeDone;
  } catch {
    return false;
  }
}

const CHAT_SESSIONS_STORAGE_KEY = 'nightowl_owl_chat_sessions_v1';
const ACTIVE_CHAT_ID_STORAGE_KEY = 'nightowl_active_chat_id_v1';
const LEGACY_CHAT_STORAGE_KEY = 'nightowl_owl_chat_v1';

function toTitleCase(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (word.length <= 3 && word === word.toUpperCase()) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function deriveChatRoomTitle(rawMessage: string): string {
  const clean = rawMessage.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Study Doubt';

  if (/how to pass tomorrow'?s exam/i.test(clean)) {
    const subjMatch = clean.match(/\(([^)]+)\)/);
    return subjMatch ? `${subjMatch[1]} Survival Plan` : 'Exam Survival Plan';
  }
  if (/give me 5-min revision summary/i.test(clean)) {
    const subjMatch = clean.match(/\(([^)]+)\)/);
    return subjMatch ? `${subjMatch[1]} 5-Min Revision` : '5-Min Revision Summary';
  }
  if (/explain this chapter like i'?m 5/i.test(clean)) {
    const subjMatch = clean.match(/\(([^)]+)\)/);
    return subjMatch ? `${subjMatch[1]} Simple Concept` : 'Chapter ELI5 Summary';
  }

  let stripped = clean
    .replace(/^(hey\s+nightowl|nightowl|oye|sun|bro|dost|please|pls|can you|could you|help me with|tell me about|what is|what are|explain|solve|how to)\s+/i, '')
    .replace(/[?!.]+$/g, '')
    .trim();

  if (stripped.length < 3) stripped = clean.replace(/[?!.]+$/g, '').trim();
  const titled = toTitleCase(stripped);
  if (titled.length <= 36) return titled;
  const cut = titled.slice(0, 36);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 16 ? cut.slice(0, lastSpace) : cut).trim()}...`;
}

function loadInitialChatState(): { sessions: OwlChatSession[]; activeId: string | null } {
  const savedSessions = readStorage<OwlChatSession[]>(CHAT_SESSIONS_STORAGE_KEY, []);
  if (Array.isArray(savedSessions) && savedSessions.length > 0) {
    const valid = savedSessions.filter((s) => s && typeof s.id === 'string' && Array.isArray(s.messages));
    const storedActiveId = readStorage<string | null>(ACTIVE_CHAT_ID_STORAGE_KEY, null);
    const matchedActive = valid.find((s) => s.id === storedActiveId)?.id ?? valid[0]?.id ?? null;
    return { sessions: valid, activeId: matchedActive };
  }

  const legacyMessages = readStorage<OwlChatMessage[]>(LEGACY_CHAT_STORAGE_KEY, []);
  if (Array.isArray(legacyMessages) && legacyMessages.length > 0) {
    const firstUser = legacyMessages.find((m) => m.role === 'user');
    const now = new Date().toISOString();
    const migrated: OwlChatSession = {
      id: `room-migrated-${Date.now()}`,
      title: deriveChatRoomTitle(firstUser?.content || 'Previous Study Chat'),
      messages: legacyMessages.slice(-60),
      createdAt: legacyMessages[0]?.createdAt || now,
      updatedAt: legacyMessages[legacyMessages.length - 1]?.createdAt || now,
    };
    return { sessions: [migrated], activeId: migrated.id };
  }

  return { sessions: [], activeId: null };
}

const StudyContext = createContext<StudyContextValue | null>(null);

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [needsWelcomeSetup, setNeedsWelcomeSetup] = useState<boolean>(() =>
    detectNeedsWelcomeSetup()
  );
  const [profile, setProfile] = useState<StudentProfile>(() => ({
    ...DEFAULT_PROFILE,
    ...readStorage<Partial<StudentProfile>>('nightowl_profile', DEFAULT_PROFILE),
  }));
  const [prefs, setPrefs] = useState<DisplayPreferences>(() => ({
    ...DEFAULT_PREFS,
    ...readStorage<Partial<DisplayPreferences>>('nightowl_prefs', DEFAULT_PREFS),
  }));
  const [examPlans, setExamPlans] = useState<ExamPlan[]>(() => readStorage('nightowl_exam_plans', []));
  const [mistakeVault, setMistakeVault] = useState<MistakeItem[]>(() => readStorage('nightowl_mistakes', []));
  const [decks, setDecks] = useState<StudyDeck[]>(() => readStorage('nightowl_decks', []));
  const [pomodoroStats, setPomodoroStats] = useState<PomodoroStats>(() => readStorage('nightowl_pomodoro', DEFAULT_POMODORO));
  const [attendanceSubjects, setAttendanceSubjects] = useState<AttendanceSubject[]>(() =>
    readStorage('nightowl_attendance', DEFAULT_ATTENDANCE)
  );
  const [quota, setQuota] = useState<AiQuotaInfo>({ used: 0, remaining: 25, limit: 25 });
  const [user, setUser] = useState<User | null>(null);
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'profile' | 'display'>('profile');
  const [courseSubjectsMap, setCourseSubjectsMap] = useState<Record<string, CourseSubjectsConfig>>(() =>
    readStorage('nightowl_course_subjects', {})
  );
  const [feedbackEntries, setFeedbackEntries] = useState<FeedbackEntry[]>(() =>
    readStorage('nightowl_feedback', [])
  );
  const [initialChat] = useState(() => loadInitialChatState());
  const [chatSessions, setChatSessions] = useState<OwlChatSession[]>(initialChat.sessions);
  const [activeChatSessionId, setActiveChatSessionId] = useState<string | null>(initialChat.activeId);
  const [chatDetailMode, setChatDetailMode] = useState<ChatDetailMode>(() =>
    readStorage<ChatDetailMode>('nightowl_chat_detail_mode_v1', 'short')
  );
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [syllabusSyncTick, setSyllabusSyncTick] = useState(0);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [reminderToast, setReminderToast] = useState<{ title: string; body: string; nativeSent: boolean } | null>(null);

  const openSettings = useCallback((tab: 'profile' | 'display' = 'profile') => {
    setSettingsTab(tab);
    setDisplayModalOpen(true);
  }, []);

  const dismissReminderToast = useCallback(() => {
    setReminderToast(null);
  }, []);

  const addFeedback = useCallback(
    (entry: Omit<FeedbackEntry, 'id' | 'createdAt'>) => {
      const next: FeedbackEntry = {
        ...entry,
        id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      setFeedbackEntries((prev) => [next, ...prev]);
    },
    []
  );

  const deleteFeedback = useCallback((id: string) => {
    setFeedbackEntries((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toggleFunnyReminders = useCallback(async () => {
    if (prefs.funnyReminders) {
      setPrefs((p) => ({ ...p, funnyReminders: false }));
      return;
    }
    const perm = await requestReminderPermission();
    setNotificationPermission(perm);
    if (perm === 'granted') {
      setPrefs((p) => ({ ...p, funnyReminders: true }));
    } else if (perm === 'denied') {
      setPrefs((p) => ({ ...p, funnyReminders: false }));
      setReminderToast({
        title: prefs.uiLanguage === 'hinglish' ? 'Notifications Blocked Hain' : 'Notifications Blocked',
        body:
          prefs.uiLanguage === 'hinglish'
            ? 'Browser settings mein Notifications allow kar de bhai, tabhi daily nudges aayenge!'
            : 'Allow notifications in your browser site settings so NightOwl can send daily nudges!',
        nativeSent: false,
      });
    } else {
      // Unsupported (e.g., restricted iframe): allow preference toggle & show in-app toast
      setPrefs((p) => ({ ...p, funnyReminders: true }));
    }
  }, [prefs.funnyReminders, prefs.uiLanguage]);

  const sendTestFunnyNotification = useCallback(async () => {
    let perm = getNotificationPermissionState();
    if (perm === 'default') {
      perm = await requestReminderPermission();
    }
    setNotificationPermission(perm);
    const { nudge } = pickNextStudyNudge(prefs.uiLanguage);
    const nativeSent = await dispatchBrowserNotification(nudge);
    setReminderToast({
      title: nudge.title,
      body: nudge.body,
      nativeSent,
    });
  }, [prefs.uiLanguage]);

  const courseKey = getCourseKey(profile);
  const presetSubjects = useMemo(() => getCoursePresetSubjects(profile), [profile]);
  const defaultSelected = useMemo(() => getDefaultSelectedSubjects(profile), [profile]);

  const availableSubjects = useMemo(() => {
    const custom = courseSubjectsMap[courseKey]?.custom || [];
    const seen = new Set<string>();
    const combined: string[] = [];
    [...presetSubjects, ...custom].forEach((s) => {
      const trimmed = s.trim();
      if (!trimmed) return;
      const lower = trimmed.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        combined.push(trimmed);
      }
    });
    return combined;
  }, [presetSubjects, courseSubjectsMap, courseKey]);

  const activeSubjects = useMemo(() => {
    const saved = courseSubjectsMap[courseKey]?.selected;
    if (Array.isArray(saved) && saved.length > 0) {
      const savedLower = new Set(saved.map((s) => s.toLowerCase()));
      const ordered = availableSubjects.filter((s) => savedLower.has(s.toLowerCase()));
      return ordered.length > 0 ? ordered : defaultSelected;
    }
    return defaultSelected;
  }, [courseSubjectsMap, courseKey, availableSubjects, defaultSelected]);

  const toggleCourseSubject = useCallback(
    (subjectName: string) => {
      const targetLower = subjectName.trim().toLowerCase();
      setCourseSubjectsMap((prev) => {
        const existing = prev[courseKey];
        const baseSelected =
          existing?.selected && existing.selected.length > 0 ? existing.selected : defaultSelected;
        const isSelected = baseSelected.some((s) => s.toLowerCase() === targetLower);
        let nextSelected: string[];
        if (isSelected) {
          if (baseSelected.length <= 1) {
            return prev; // Keep at least 1 subject active
          }
          nextSelected = baseSelected.filter((s) => s.toLowerCase() !== targetLower);
        } else {
          nextSelected = [...baseSelected, subjectName.trim()];
        }
        return {
          ...prev,
          [courseKey]: {
            custom: existing?.custom || [],
            selected: nextSelected,
          },
        };
      });
    },
    [courseKey, defaultSelected]
  );

  const addCustomCourseSubject = useCallback(
    (subjectName: string) => {
      const clean = subjectName.trim();
      if (!clean) return;
      const cleanLower = clean.toLowerCase();
      setCourseSubjectsMap((prev) => {
        const existing = prev[courseKey];
        const existingCustom = existing?.custom || [];
        const baseSelected =
          existing?.selected && existing.selected.length > 0 ? existing.selected : defaultSelected;

        const matchPreset = [...presetSubjects, ...existingCustom].find(
          (s) => s.toLowerCase() === cleanLower
        );
        const canonicalName = matchPreset || clean;

        const nextCustom = matchPreset
          ? existingCustom
          : [...existingCustom, canonicalName];
        const alreadySelected = baseSelected.some((s) => s.toLowerCase() === cleanLower);
        const nextSelected = alreadySelected ? baseSelected : [...baseSelected, canonicalName];

        return {
          ...prev,
          [courseKey]: {
            custom: nextCustom,
            selected: nextSelected,
          },
        };
      });
    },
    [courseKey, defaultSelected, presetSubjects]
  );

  const resetCourseSubjects = useCallback(() => {
    setCourseSubjectsMap((prev) => {
      const next = { ...prev };
      delete next[courseKey];
      return next;
    });
  }, [courseKey]);

  // Sync HTML attributes for Theme, Custom Accent, Blue-Light Intensity & Font Scale
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute('data-theme', prefs.theme);
    html.setAttribute('data-font-scale', prefs.fontScale);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const colorMap: Record<DisplayPreferences['theme'], string> = {
        navy: '#0B1120',
        amoled: '#000000',
        light: '#F8FAFC',
        sepia: '#F4ECD8',
        forest: '#0B1612',
        lavender: '#EEE9F8',
        sunset: '#1C101B',
        cyberpunk: '#09091B',
      };
      metaTheme.setAttribute('content', colorMap[prefs.theme]);
    }

    // Apply or clear custom accent hex while preserving accessible foreground contrast
    const hex = prefs.customAccent;
    if (hex && /^#[0-9a-fA-F]{6}$/.test(hex)) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const fg = luminance > 0.45 ? '#0B1120' : '#FFFFFF';
      const hoverR = luminance > 0.5 ? Math.max(0, r - 20) : Math.min(255, r + 24);
      const hoverG = luminance > 0.5 ? Math.max(0, g - 20) : Math.min(255, g + 24);
      const hoverB = luminance > 0.5 ? Math.max(0, b - 20) : Math.min(255, b + 24);
      html.style.setProperty('--accent', hex);
      html.style.setProperty('--accent-hover', `rgb(${hoverR}, ${hoverG}, ${hoverB})`);
      html.style.setProperty('--accent-fg', fg);
      html.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.16)`);
    } else {
      html.style.removeProperty('--accent');
      html.style.removeProperty('--accent-hover');
      html.style.removeProperty('--accent-fg');
      html.style.removeProperty('--accent-soft');
    }

    // Scale warm eye-protection overlay smoothly without washing out text contrast
    const intensity = Math.min(100, Math.max(10, Number(prefs.blueLightIntensity) || 55));
    const opacity = (0.04 + (intensity / 100) * 0.2).toFixed(3);
    html.style.setProperty('--blue-light-opacity', opacity);
  }, [prefs.theme, prefs.customAccent, prefs.fontScale, prefs.blueLightIntensity]);

  // Persist localStorage (defer initial profile write until 1-step welcome setup completes)
  useEffect(() => {
    if (!needsWelcomeSetup) {
      writeStorage('nightowl_profile', profile);
    }
  }, [profile, needsWelcomeSetup]);

  const completeWelcomeSetup = useCallback(() => {
    writeStorage('nightowl_profile', profile);
    writeStorage(WELCOME_DONE_KEY, '1');
    setNeedsWelcomeSetup(false);
  }, [profile]);
  useEffect(() => writeStorage('nightowl_prefs', prefs), [prefs]);
  useEffect(() => writeStorage('nightowl_course_subjects', courseSubjectsMap), [courseSubjectsMap]);
  useEffect(() => writeStorage('nightowl_exam_plans', examPlans), [examPlans]);
  useEffect(() => writeStorage('nightowl_mistakes', mistakeVault), [mistakeVault]);
  useEffect(() => writeStorage('nightowl_decks', decks), [decks]);
  useEffect(() => writeStorage('nightowl_pomodoro', pomodoroStats), [pomodoroStats]);
  useEffect(() => writeStorage('nightowl_attendance', attendanceSubjects), [attendanceSubjects]);
  useEffect(() => writeStorage('nightowl_feedback', feedbackEntries), [feedbackEntries]);
  useEffect(() => {
    const trimmed = chatSessions.slice(0, 50).map((s) => ({
      ...s,
      messages: s.messages.slice(-60),
    }));
    writeStorage(CHAT_SESSIONS_STORAGE_KEY, trimmed);
  }, [chatSessions]);

  useEffect(() => {
    writeStorage(ACTIVE_CHAT_ID_STORAGE_KEY, activeChatSessionId);
  }, [activeChatSessionId]);

  useEffect(() => {
    writeStorage('nightowl_chat_detail_mode_v1', chatDetailMode);
  }, [chatDetailMode]);

  const activeChatSession = useMemo(
    () => chatSessions.find((s) => s.id === activeChatSessionId) ?? null,
    [chatSessions, activeChatSessionId]
  );

  const chatMessages = useMemo(
    () => activeChatSession?.messages ?? [],
    [activeChatSession]
  );

  const sendChatMessage = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || chatLoading) return;

      const nowIso = new Date().toISOString();
      const userMsg: OwlChatMessage = {
        id: `chat-u-${Date.now()}`,
        role: 'user',
        content: clean,
        createdAt: nowIso,
      };

      const existingRoom = chatSessions.find((s) => s.id === activeChatSessionId);
      const targetSessionId =
        existingRoom?.id ?? `room-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const priorHistory = (existingRoom?.messages ?? []).slice(-12);

      if (existingRoom) {
        setChatSessions((prev) => {
          const updated = prev.map((s) => {
            if (s.id !== targetSessionId) return s;
            const nextMsgs = [...s.messages, userMsg];
            const nextTitle =
              !s.customTitle && s.messages.length === 0 ? deriveChatRoomTitle(clean) : s.title;
            return {
              ...s,
              title: nextTitle,
              messages: nextMsgs,
              updatedAt: nowIso,
            };
          });
          // Move active room to top
          const activeItem = updated.find((s) => s.id === targetSessionId);
          return activeItem
            ? [activeItem, ...updated.filter((s) => s.id !== targetSessionId)]
            : updated;
        });
      } else {
        const newRoom: OwlChatSession = {
          id: targetSessionId,
          title: deriveChatRoomTitle(clean),
          messages: [userMsg],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setChatSessions((prev) => [newRoom, ...prev].slice(0, 50));
        setActiveChatSessionId(targetSessionId);
      }

      setChatLoading(true);
      setChatError(null);

      try {
        const res = await chatWithNightOwlAi({
          userMessage: clean,
          history: priorHistory,
          board: profile.board,
          classYear: profile.classYear,
          stream: profile.stream,
          medium: profile.medium,
          studentName: profile.studentName || '',
          detailMode: chatDetailMode,
          uiLanguage: prefs.uiLanguage,
          activeSubjects,
        });
        if (res.quota) {
          setQuota(res.quota);
        }

        const replyIso = new Date().toISOString();
        const owlMsg: OwlChatMessage = {
          id: `chat-o-${Date.now()}`,
          role: 'owl',
          content: res.reply,
          verifiedCalculation: res.calculationChecked,
          followUpSuggestions: res.followUpSuggestions,
          createdAt: replyIso,
        };
        setChatSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? { ...s, messages: [...s.messages, owlMsg], updatedAt: replyIso }
              : s
          )
        );
      } catch (err) {
        setChatError(err instanceof Error ? err.message : 'NightOwl could not reply right now.');
      } finally {
        setChatLoading(false);
      }
    },
    [
      activeChatSessionId,
      activeSubjects,
      chatDetailMode,
      chatLoading,
      chatSessions,
      prefs.uiLanguage,
      profile.board,
      profile.classYear,
      profile.medium,
      profile.stream,
      profile.studentName,
    ]
  );

  const createNewChatSession = useCallback(() => {
    setActiveChatSessionId(null);
    setChatError(null);
  }, []);

  const selectChatSession = useCallback((id: string) => {
    setActiveChatSessionId(id);
    setChatError(null);
  }, []);

  const renameChatSession = useCallback((id: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setChatSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: clean, customTitle: true } : s))
    );
  }, []);

  const deleteChatSession = useCallback(
    (id: string) => {
      const remaining = chatSessions.filter((s) => s.id !== id);
      setChatSessions(remaining);
      if (activeChatSessionId === id) {
        setActiveChatSessionId(remaining[0]?.id ?? null);
        setChatError(null);
      }
    },
    [activeChatSessionId, chatSessions]
  );

  const deleteChatMessage = useCallback(
    (id: string) => {
      if (!activeChatSessionId) return;
      const target = chatSessions.find((s) => s.id === activeChatSessionId);
      if (!target) return;
      const filtered = target.messages.filter((m) => m.id !== id);
      if (filtered.length > 0) {
        setChatSessions((prev) =>
          prev.map((s) => (s.id === activeChatSessionId ? { ...s, messages: filtered } : s))
        );
      } else {
        const remaining = chatSessions.filter((s) => s.id !== activeChatSessionId);
        setChatSessions(remaining);
        setActiveChatSessionId(remaining[0]?.id ?? null);
      }
    },
    [activeChatSessionId, chatSessions]
  );

  const clearChatHistory = useCallback(() => {
    if (!activeChatSessionId) {
      setChatError(null);
      return;
    }
    deleteChatSession(activeChatSessionId);
  }, [activeChatSessionId, deleteChatSession]);

  // Run daily funny study reminder check (max 1-2 per day when enabled & granted)
  useEffect(() => {
    if (!prefs.funnyReminders) return;
    let cancelled = false;

    const checkAndNotify = async () => {
      if (cancelled) return;
      const result = await maybeSendDailyFunnyNudge(prefs.funnyReminders, prefs.uiLanguage);
      if (result.sent && result.nudge && !cancelled) {
        setReminderToast({
          title: result.nudge.title,
          body: result.nudge.body,
          nativeSent: true,
        });
      }
    };

    const initialTimer = window.setTimeout(() => {
      void checkAndNotify();
    }, 4000);
    const interval = window.setInterval(() => {
      void checkAndNotify();
    }, 5 * 60 * 1000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkAndNotify();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [prefs.funnyReminders, prefs.uiLanguage]);

  // Auto-dismiss in-app reminder toast after 6.5s
  useEffect(() => {
    if (!reminderToast) return;
    const timer = window.setTimeout(() => setReminderToast(null), 6500);
    return () => window.clearTimeout(timer);
  }, [reminderToast]);

  // Keep Attendance subjects aligned with the student's chosen subjects while preserving lecture counts
  useEffect(() => {
    setAttendanceSubjects((prev) => {
      const byLower = new Map(prev.map((s) => [s.name.trim().toLowerCase(), s]));
      const fallbackTarget = prev[0]?.targetPercent || 75;
      const next = activeSubjects.map((name, idx) => {
        const existing = byLower.get(name.trim().toLowerCase());
        if (existing) {
          return existing.name === name ? existing : { ...existing, name };
        }
        return {
          id: `att-${Date.now()}-${idx}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name,
          attended: 0,
          total: 0,
          targetPercent: fallbackTarget,
        };
      });
      const unchanged =
        next.length === prev.length &&
        next.every((item, i) => item.id === prev[i]?.id && item.name === prev[i]?.name);
      return unchanged ? prev : next;
    });
  }, [activeSubjects]);

  // Background full-syllabus pre-fetcher whenever course profile or subjects change
  useEffect(() => {
    let cancelled = false;

    const timer = window.setTimeout(() => {
      void (async () => {
        for (const subj of activeSubjects) {
          if (cancelled) return;
          const cleanSubj = subj.trim();
          if (!cleanSubj) continue;
          const cacheKey = buildStudyCacheKey([
            profile.board,
            profile.classYear,
            profile.stream,
            profile.medium,
            cleanSubj,
          ]);
          const existing = readStudyCache<Array<{ title: string }>>('syllabus', cacheKey);
          if (existing && existing.length > 0) continue;

          try {
            const res = await generateSyllabusAi({
              board: profile.board,
              classYear: profile.classYear,
              stream: profile.stream,
              medium: profile.medium,
              subject: cleanSubj,
              consumeQuota: false,
            });
            if (!cancelled && res.chapters.length > 0) {
              writeStudyCache('syllabus', cacheKey, res.chapters);
              setSyllabusSyncTick((t) => t + 1);
            }
          } catch {
            // Stop silent background sync if server/key is unavailable
            break;
          }
        }
      })();
    }, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [profile.board, profile.classYear, profile.stream, profile.medium, activeSubjects]);

  const refreshQuota = useCallback(async () => {
    try {
      const q = await fetchServerQuota();
      setQuota(q);
    } catch {
      // Ignore transient quota fetch error
    }
  }, []);

  useEffect(() => {
    void refreshQuota();
  }, [refreshQuota]);

  // Optional Supabase Auth listener + Cloud Sync
  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;
    sb.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUser(data.user);
        void loadStudyDataFromCloud(data.user).then((cloud) => {
          if (!cloud) return;
          if (Array.isArray(cloud.exam_plans) && cloud.exam_plans.length > 0) {
            setExamPlans(cloud.exam_plans as ExamPlan[]);
          }
          if (Array.isArray(cloud.mistake_vault) && cloud.mistake_vault.length > 0) {
            setMistakeVault(cloud.mistake_vault as MistakeItem[]);
          }
          if (Array.isArray(cloud.flashcard_decks) && cloud.flashcard_decks.length > 0) {
            setDecks(cloud.flashcard_decks as StudyDeck[]);
          }
          if (cloud.pomodoro_stats && typeof cloud.pomodoro_stats === 'object') {
            const p = cloud.pomodoro_stats as PomodoroStats;
            if (p.totalMinutes) setPomodoroStats(p);
          }
          if (Array.isArray(cloud.attendance_subjects) && cloud.attendance_subjects.length > 0) {
            setAttendanceSubjects(cloud.attendance_subjects as AttendanceSubject[]);
          }
        });
      }
    });

    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => {
      void syncStudyDataToCloud(user, {
        exam_plans: examPlans,
        mistake_vault: mistakeVault,
        flashcard_decks: decks,
        pomodoro_stats: pomodoroStats,
        attendance_subjects: attendanceSubjects,
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [user, examPlans, mistakeVault, decks, pomodoroStats, attendanceSubjects]);

  const logMistake = useCallback((item: Omit<MistakeItem, 'attempts' | 'lastPracticedAt' | 'mastered'>) => {
    setMistakeVault((prev) => {
      const existingIdx = prev.findIndex((m) => m.id === item.id || m.question === item.question);
      const now = new Date().toISOString();
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          previousAnswer: item.previousAnswer,
          correctStepOrAnswer: item.correctStepOrAnswer,
          missedPoints: item.missedPoints,
          mastered: false,
          attempts: next[existingIdx].attempts + 1,
          lastPracticedAt: now,
        };
        return next;
      }
      return [
        {
          ...item,
          mastered: false,
          attempts: 1,
          lastPracticedAt: now,
        },
        ...prev,
      ];
    });
  }, []);

  const markMistakeMastered = useCallback((id: string, mastered: boolean) => {
    setMistakeVault((prev) =>
      prev.map((m) =>
        m.id === id ? { ...m, mastered, lastPracticedAt: new Date().toISOString() } : m
      )
    );
  }, []);

  return (
    <StudyContext.Provider
      value={{
        profile,
        setProfile,
        prefs,
        setPrefs,
        quota,
        setQuota,
        refreshQuota,
        examPlans,
        setExamPlans,
        mistakeVault,
        setMistakeVault,
        logMistake,
        markMistakeMastered,
        decks,
        setDecks,
        pomodoroStats,
        setPomodoroStats,
        attendanceSubjects,
        setAttendanceSubjects,
        user,
        cloudModalOpen,
        setCloudModalOpen,
        displayModalOpen,
        setDisplayModalOpen,
        settingsTab,
        setSettingsTab,
        openSettings,
        feedbackModalOpen,
        setFeedbackModalOpen,
        feedbackEntries,
        addFeedback,
        deleteFeedback,
        notificationPermission,
        toggleFunnyReminders,
        sendTestFunnyNotification,
        reminderToast,
        dismissReminderToast,
        availableSubjects,
        activeSubjects,
        toggleCourseSubject,
        addCustomCourseSubject,
        resetCourseSubjects,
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
        clearChatHistory,
        syllabusSyncTick,
        needsWelcomeSetup,
        completeWelcomeSetup,
      }}
    >
      {children}
      {prefs.blueLightFilter && <div className="blue-light-overlay" aria-hidden="true" />}
      {reminderToast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-20 md:bottom-5 right-4 z-[60] max-w-sm rounded-2xl border border-[var(--accent)]/60 bg-[var(--bg-surface)] p-4 shadow-2xl flex items-start gap-3"
        >
          <img
            src="/nightowl-emblem.png"
            alt=""
            className="w-9 h-9 rounded-xl border border-[var(--border-hairline)] bg-[#0d162a] shrink-0 object-cover"
          />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-[var(--accent)]">{reminderToast.title}</div>
            <p className="mt-0.5 text-xs text-[var(--text-primary)] leading-relaxed">{reminderToast.body}</p>
            <div className="mt-1 text-[10px] text-[var(--text-muted)]">
              {reminderToast.nativeSent
                ? prefs.uiLanguage === 'hinglish'
                  ? 'Browser notification bhi bhej diya!'
                  : 'Browser notification sent!'
                : prefs.uiLanguage === 'hinglish'
                  ? 'In-app nudge preview'
                  : 'In-app nudge preview'}
            </div>
          </div>
          <button
            type="button"
            onClick={dismissReminderToast}
            aria-label="Dismiss notification"
            className="text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1.5 py-0.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
    </StudyContext.Provider>
  );
};

export function useStudy() {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudy must be used inside StudyProvider');
  return ctx;
}
