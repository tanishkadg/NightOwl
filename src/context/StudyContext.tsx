import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import type { User } from '@supabase/supabase-js';
import type {
  AiQuotaInfo,
  AttendanceSubject,
  CourseSubjectsConfig,
  DisplayPreferences,
  ExamPlan,
  MistakeItem,
  PomodoroStats,
  StudentProfile,
  StudyDeck,
} from '../types/nightowl';
import { apiGet, readStorage, writeStorage } from '../lib/storage';
import { getCourseKey, getCoursePresetSubjects, getDefaultSelectedSubjects } from '../lib/subjects';
import { getSupabaseClient, loadStudyDataFromCloud, syncStudyDataToCloud } from '../lib/supabase';

const DEFAULT_PROFILE: StudentProfile = {
  board: 'CBSE',
  classYear: '12th',
  stream: 'Science PCM',
  medium: 'English',
};

const DEFAULT_PREFS: DisplayPreferences = {
  theme: 'navy',
  customAccent: null,
  fontScale: 'default',
  blueLightFilter: false,
  blueLightIntensity: 55,
  uiLanguage: 'en',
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
  availableSubjects: string[];
  activeSubjects: string[];
  toggleCourseSubject: (subjectName: string) => void;
  addCustomCourseSubject: (subjectName: string) => void;
  resetCourseSubjects: () => void;
}

const StudyContext = createContext<StudyContextValue | null>(null);

export const StudyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<StudentProfile>(() => readStorage('nightowl_profile', DEFAULT_PROFILE));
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
  const [quota, setQuota] = useState<AiQuotaInfo>({ remaining: 8, used: 0, limit: 8 });
  const [user, setUser] = useState<User | null>(null);
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'profile' | 'display'>('profile');
  const [courseSubjectsMap, setCourseSubjectsMap] = useState<Record<string, CourseSubjectsConfig>>(() =>
    readStorage('nightowl_course_subjects', {})
  );

  const openSettings = useCallback((tab: 'profile' | 'display' = 'profile') => {
    setSettingsTab(tab);
    setDisplayModalOpen(true);
  }, []);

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

  // Persist localStorage
  useEffect(() => writeStorage('nightowl_profile', profile), [profile]);
  useEffect(() => writeStorage('nightowl_prefs', prefs), [prefs]);
  useEffect(() => writeStorage('nightowl_course_subjects', courseSubjectsMap), [courseSubjectsMap]);
  useEffect(() => writeStorage('nightowl_exam_plans', examPlans), [examPlans]);
  useEffect(() => writeStorage('nightowl_mistakes', mistakeVault), [mistakeVault]);
  useEffect(() => writeStorage('nightowl_decks', decks), [decks]);
  useEffect(() => writeStorage('nightowl_pomodoro', pomodoroStats), [pomodoroStats]);
  useEffect(() => writeStorage('nightowl_attendance', attendanceSubjects), [attendanceSubjects]);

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

  const refreshQuota = useCallback(async () => {
    try {
      const q = await apiGet<AiQuotaInfo>('/api/quota');
      setQuota(q);
    } catch {
      // Offline or unavailable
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
        availableSubjects,
        activeSubjects,
        toggleCourseSubject,
        addCustomCourseSubject,
        resetCourseSubjects,
      }}
    >
      {children}
      {prefs.blueLightFilter && <div className="blue-light-overlay" aria-hidden="true" />}
    </StudyContext.Provider>
  );
};

export function useStudy() {
  const ctx = useContext(StudyContext);
  if (!ctx) throw new Error('useStudy must be used inside StudyProvider');
  return ctx;
}
