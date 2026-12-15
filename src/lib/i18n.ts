import type { UiLanguage } from '../types/nightowl';

export const COPY = {
  en: {
    tagline: 'Late-night study companion for school & college',
    heroTitle: 'Study smarter after midnight, zero paywalls.',
    heroSubtitle:
      'Auto-plan board exams, practice real PYQs & AI-checked theory answers, turn notes into flashcards, focus in a live Pomodoro room, and track attendance offline.',
    startPlanning: 'Open Exam Planner',
    tryMocks: 'Practice Mock Tests',
    profileHeading: 'Your Study Profile',
    profileHint: 'Tailors syllabi, mock tests & PYQs automatically—saved on your device.',
    displaySettings: 'Settings',
    cloudSync: 'Cloud Sync',
    offlineReady: 'Offline PWA Ready',
    zeroLogin: 'No login required · Works offline',
    nav: {
      planner: 'Exam Planner',
      mocks: 'Mock Tests',
      quizzes: 'Quiz Maker',
      pomodoro: 'Pomodoro',
      attendance: 'Attendance',
    },
    tools: {
      plannerTitle: 'Exam Planner',
      plannerDesc: 'Auto-fetch board chapters and build a weighted daily countdown timetable.',
      mocksTitle: 'Mock Tests & PYQs',
      mocksDesc: 'Practice 1M MCQs, AI-checked theory answers, PYQ sheets, and Mistake Vault.',
      quizTitle: 'Flashcards & Quiz',
      quizDesc: 'Turn notes or PDFs into KaTeX flashcards and shareable MCQ quizzes.',
      pomodoroTitle: 'Pomodoro Room',
      pomodoroDesc: 'Focus timer with ambient sound mixer, streak heatmap, and live study count.',
      attendanceTitle: 'Attendance Calculator',
      attendanceDesc: 'Check safe bunks and recovery classes for CBSE, MU, AKTU, VTU, and DU.',
    },
  },
  hinglish: {
    tagline: 'School aur college students ka free late-night study partner',
    heroTitle: 'Raat bhar smart padhai, bina kisi login ya fee ke.',
    heroSubtitle:
      'Board syllabus auto-import karo, MCQs + Theory mock tests aur repeated PYQs solve karo, notes se flashcards banao, Pomodoro room mein focus karo aur attendance track karo.',
    startPlanning: 'Exam Planner Kholo',
    tryMocks: 'Mock Test Shuru Karo',
    profileHeading: 'Aapka Study Profile',
    profileHint: 'Iske hisaab se syllabus, mock tests aur PYQs auto-load honge—device par save rehta hai.',
    displaySettings: 'Settings',
    cloudSync: 'Cloud Sync',
    offlineReady: 'Offline PWA Ready',
    zeroLogin: 'Login zaroori nahi · Offline bhi chalta hai',
    nav: {
      planner: 'Exam Planner',
      mocks: 'Mock Tests',
      quizzes: 'Quiz Maker',
      pomodoro: 'Pomodoro',
      attendance: 'Attendance',
    },
    tools: {
      plannerTitle: 'Exam Planner',
      plannerDesc: 'Board chapters auto-fetch karo aur weighted daily study timetable banao.',
      mocksTitle: 'Mock Tests & PYQs',
      mocksDesc: '1M MCQs, AI theory evaluation, PYQ sheets aur Mistake Vault ek saath.',
      quizTitle: 'Flashcards & Quiz',
      quizDesc: 'Notes ya PDFs ko turant KaTeX flashcards aur shareable quiz mein badlo.',
      pomodoroTitle: 'Pomodoro Room',
      pomodoroDesc: 'Ambient rain/noise mixer, streak heatmap aur live focus room timer.',
      attendanceTitle: 'Attendance Calculator',
      attendanceDesc: 'CBSE, MU, AKTU, VTU aur DU ke liye safe bunks aur recovery classes dekho.',
    },
  },
} as const;

export function t(lang: UiLanguage) {
  return COPY[lang] || COPY.en;
}
