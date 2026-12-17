export type BoardOption =
  | 'CBSE'
  | 'ICSE'
  | 'Maharashtra State Board'
  | 'UP Board'
  | 'Bihar Board'
  | 'Rajasthan'
  | 'Gujarat'
  | 'Tamil Nadu'
  | 'Karnataka'
  | 'West Bengal'
  | 'University/College'
  | 'Other';

export type ClassOption = '9th' | '10th' | '11th' | '12th' | 'FY' | 'SY' | 'TY';

export type StreamOption =
  | 'Science PCM'
  | 'Science PCB'
  | 'Commerce'
  | 'Arts/Humanities'
  | 'Engineering'
  | 'General';

export type MediumOption = 'English' | 'Hindi' | 'Marathi' | 'Hinglish';

export type ThemeId =
  | 'navy'
  | 'amoled'
  | 'light'
  | 'sepia'
  | 'forest'
  | 'lavender'
  | 'sunset'
  | 'cyberpunk';

export type FontScale = 'small' | 'default' | 'large' | 'xl';

export type UiLanguage = 'en' | 'hinglish';

export interface StudentProfile {
  board: BoardOption;
  classYear: ClassOption;
  stream: StreamOption;
  medium: MediumOption;
  studentName?: string;
}

export interface DisplayPreferences {
  theme: ThemeId;
  customAccent: string | null;
  fontScale: FontScale;
  blueLightFilter: boolean;
  blueLightIntensity: number;
  uiLanguage: UiLanguage;
  funnyReminders: boolean;
}

export interface FeedbackEntry {
  id: string;
  rating: 1 | 2 | 3 | 4 | 5;
  ratingLabel: string;
  tags: string[];
  message: string;
  uiLanguage: UiLanguage;
  createdAt: string;
}

export interface CourseSubjectsConfig {
  selected: string[];
  custom: string[];
}

export interface AiQuotaInfo {
  remaining: number;
  used: number;
  limit: number;
}

// Tool 1: Exam Planner
export type ChapterDifficulty = 'Weak' | 'Medium' | 'Strong';

export interface SyllabusChapter {
  id: string;
  title: string;
  weightageHint: string;
  estimatedHours: number;
  selected: boolean;
  difficulty: ChapterDifficulty;
}

export interface StudyTask {
  id: string;
  date: string; // YYYY-MM-DD
  subject: string;
  chapterTitle: string;
  difficulty: ChapterDifficulty;
  durationMins: number;
  isRevision: boolean;
  completed: boolean;
}

export interface ExamPlan {
  id: string;
  examName: string;
  subject: string;
  examDate: string; // YYYY-MM-DD
  chapters: SyllabusChapter[];
  tasks: StudyTask[];
  createdAt: string;
}

// Tool 2: Mock Tests, Theory Evaluator & PYQ Bank
export interface MockQuestion {
  id: string;
  type: 'mcq' | 'theory';
  marks: number;
  chapter: string;
  question: string;
  options?: string[];
  correctOptionIndex?: number;
  markingPoints?: string[];
  modelAnswer: string;
  explanation: string;
}

export interface TheoryEvaluationResult {
  awardedMarks: number;
  maxMarks: number;
  isMastered: boolean;
  matchedPoints: string[];
  missedPoints: string[];
  feedback: string;
  improvedModelAnswer: string;
}

export interface PyqItem {
  id: string;
  type: 'mcq' | 'theory';
  marks: number;
  chapter: string;
  frequencyTag: string;
  yearsAppeared: string;
  question: string;
  options?: string[];
  correctOptionIndex?: number;
  modelAnswer: string;
  examinerTip: string;
}

export interface MistakeItem {
  id: string;
  subject: string;
  chapter: string;
  type: 'mcq' | 'theory';
  marks: number;
  question: string;
  options?: string[];
  correctOptionIndex?: number;
  previousAnswer: string;
  correctStepOrAnswer: string;
  missedPoints?: string[];
  mastered: boolean;
  attempts: number;
  lastPracticedAt: string;
}

// Tool 3: Notes-to-Flashcard & Quiz Maker
export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
  box: number; // Spaced repetition bucket 1..3
}

export interface DeckMcq {
  id: string;
  question: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
}

export interface StudyDeck {
  id: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  createdAt: string;
  flashcards: FlashcardItem[];
  mcqs: DeckMcq[];
}

// Tool 4: Pomodoro Study Room
export interface PomodoroSessionLog {
  date: string; // YYYY-MM-DD
  minutes: number;
  sessions: number;
}

export interface PomodoroStats {
  dailyLogs: Record<string, PomodoroSessionLog>;
  totalMinutes: number;
  bestStreak: number;
}

// Tool 5: Attendance Calculator
export interface AttendanceSubject {
  id: string;
  name: string;
  attended: number;
  total: number;
  targetPercent: number;
}

// Tool 6: Camera & PDF Doubt Solver (Two-Pass Verified)
export interface DoubtStepCheck {
  stepCheck: string;
  passed: boolean;
}

export interface DoubtSolution {
  id: string;
  detectedQuestion: string;
  subjectHint: string;
  keyFormula: string;
  pass1Steps: string[];
  pass1Answer: string;
  finalSteps: string[];
  finalAnswer: string;
  verificationStatus: 'double-verified' | 'corrected-and-verified' | 'needs-review';
  checks: DoubtStepCheck[];
  correctionNote: string;
  confidenceNote: string;
  sourceType: 'photo' | 'pdf' | 'text';
  createdAt: string;
}

// Tool 7: Auto-Syllabus & Textbook Verifier
export interface VerifiedChapterItem {
  title: string;
  weightageHint: string;
  estimatedHours: number;
  verifiedFromTextbook?: boolean;
}

export interface TextbookVerificationResult {
  detectedBookTitle: string;
  matchedCount: number;
  missingFromApp: string[];
  extraInApp: string[];
  summary: string;
  verifiedChapters: VerifiedChapterItem[];
}

// Tool 8: Chat with NightOwl Study Buddy
export type ChatDetailMode = 'short' | 'detailed';

export interface OwlChatMessage {
  id: string;
  role: 'user' | 'owl';
  content: string;
  verifiedCalculation?: boolean;
  followUpSuggestions?: string[];
  createdAt: string;
}

export interface OwlChatSession {
  id: string;
  title: string;
  customTitle?: boolean;
  messages: OwlChatMessage[];
  createdAt: string;
  updatedAt: string;
}

