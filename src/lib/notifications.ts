import type { UiLanguage } from '../types/nightowl';

const NUDGE_LOG_KEY = 'nightowl_nudge_log';
const MAX_DAILY_NUDGES = 2;
const MIN_NUDGE_GAP_MS = 4 * 60 * 60 * 1000; // 4 hours between daily nudges

interface NudgeLog {
  date: string;
  count: number;
  lastSentAt: number;
  lastIndex: number;
}

export interface StudyNudge {
  title: string;
  body: string;
}

const FUNNY_NUDGES: Record<UiLanguage, StudyNudge[]> = {
  en: [
    {
      title: 'NightOwl Alert: Topper Watch',
      body: 'Psst... that front-bencher already finished 2 chapters while you watched reels. Give me 15 mins?',
    },
    {
      title: 'Message From Future You',
      body: 'Do 1 Pomodoro right now so we do not cry over 8 chapters at 2 AM before the exam.',
    },
    {
      title: 'Your Syllabus Called',
      body: 'It says "please open me once before the invigilator hands out the question paper."',
    },
    {
      title: 'Bunk-o-Meter Check',
      body: 'Can you safely skip tomorrow morning lecture or is it time to act sincere in row 1?',
    },
    {
      title: 'Brain Cell Refill',
      body: 'Pause the scrolling, bestie. Flip 5 flashcards and earn guilt-free chai time.',
    },
    {
      title: 'PYQ Cheat Code',
      body: 'Examiners recycle the same questions every year. Knock out 3 repeated PYQs right now!',
    },
    {
      title: 'Zero Panic Protocol',
      body: 'Even 25 minutes today beats 5 hours of last-minute panic. Lock in with rain sounds!',
    },
  ],
  hinglish: [
    {
      title: 'NightOwl Alert: Topper Spot Hua',
      body: 'Bhai front-bencher ne 2 chapter khatam kar liye jab tak tu reels dekh raha tha. 15 min padh le!',
    },
    {
      title: 'Future Self Ka Message',
      body: 'Abhi 1 Pomodoro nipta de yaar, warna exam se pehle raat 2 baje rona padega.',
    },
    {
      title: 'Syllabus Bula Raha Hai',
      body: 'Syllabus bol raha hai: "Bhai kam se kam exam hall ke bahar toh mat padhna mujhe."',
    },
    {
      title: 'Bunk-o-Meter Reminder',
      body: 'Kal subah ka lecture bunk maar sakte ho ya front row mein acting karni padegi? Check kar le!',
    },
    {
      title: 'Dimaag Recharge Kar Le',
      body: 'Scrolling thoda rok de dost. Sirf 5 flashcards flip kar, phir full guilt-free chill!',
    },
    {
      title: 'PYQ Jugaad Alert',
      body: 'Examiners har saal wahi repeated sawal chipkate hain. Chal 3 pakke PYQs abhi dekh lete hain!',
    },
    {
      title: 'No Tension Bhai',
      body: 'Aaj ka 25 minute ka lock-in, exam se ek din pehle ke 5 ghante ke panic se better hai!',
    },
  ],
};

function todayDateKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function readNudgeLog(): NudgeLog {
  const today = todayDateKey();
  try {
    const raw = localStorage.getItem(NUDGE_LOG_KEY);
    if (!raw) return { date: today, count: 0, lastSentAt: 0, lastIndex: -1 };
    const parsed = JSON.parse(raw) as Partial<NudgeLog>;
    if (parsed.date !== today) {
      return { date: today, count: 0, lastSentAt: 0, lastIndex: typeof parsed.lastIndex === 'number' ? parsed.lastIndex : -1 };
    }
    return {
      date: today,
      count: Number(parsed.count) || 0,
      lastSentAt: Number(parsed.lastSentAt) || 0,
      lastIndex: typeof parsed.lastIndex === 'number' ? parsed.lastIndex : -1,
    };
  } catch {
    return { date: today, count: 0, lastSentAt: 0, lastIndex: -1 };
  }
}

function writeNudgeLog(log: NudgeLog) {
  try {
    localStorage.setItem(NUDGE_LOG_KEY, JSON.stringify(log));
  } catch {
    // Ignore storage quota errors
  }
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestReminderPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function pickNextStudyNudge(lang: UiLanguage, prevIndex = -1): { nudge: StudyNudge; index: number } {
  const pool = FUNNY_NUDGES[lang] || FUNNY_NUDGES.en;
  let nextIdx = Math.floor(Math.random() * pool.length);
  if (pool.length > 1 && nextIdx === prevIndex) {
    nextIdx = (nextIdx + 1) % pool.length;
  }
  return { nudge: pool[nextIdx], index: nextIdx };
}

export async function dispatchBrowserNotification(nudge: StudyNudge): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 800)),
      ]);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(nudge.title, {
          body: nudge.body,
          icon: '/pwa-192x192.png',
          badge: '/nightowl-emblem.png',
          tag: 'nightowl-funny-nudge',
        });
        return true;
      }
    }
  } catch {
    // Fallback to Notification constructor below
  }

  try {
    new Notification(nudge.title, {
      body: nudge.body,
      icon: '/pwa-192x192.png',
      tag: 'nightowl-funny-nudge',
    });
    return true;
  } catch {
    return false;
  }
}

export async function maybeSendDailyFunnyNudge(
  enabled: boolean,
  lang: UiLanguage
): Promise<{ sent: boolean; nudge?: StudyNudge }> {
  if (!enabled) return { sent: false };
  if (getNotificationPermissionState() !== 'granted') return { sent: false };

  const log = readNudgeLog();
  if (log.count >= MAX_DAILY_NUDGES) {
    return { sent: false };
  }
  const now = Date.now();
  if (log.lastSentAt > 0 && now - log.lastSentAt < MIN_NUDGE_GAP_MS) {
    return { sent: false };
  }

  const { nudge, index } = pickNextStudyNudge(lang, log.lastIndex);
  const ok = await dispatchBrowserNotification(nudge);
  if (!ok) return { sent: false };

  writeNudgeLog({
    date: log.date,
    count: log.count + 1,
    lastSentAt: now,
    lastIndex: index,
  });

  return { sent: true, nudge };
}

export function getTodayNudgeCount(): number {
  return readNudgeLog().count;
}
