import { apiGet, apiPost } from './storage';
import type {
  AiQuotaInfo,
  DoubtSolution,
  DoubtStepCheck,
  MockQuestion,
  OwlChatMessage,
  PyqItem,
  StudyDeck,
  TextbookVerificationResult,
  TheoryEvaluationResult,
  UiLanguage,
} from '../types/nightowl';

export interface GeminiCallOptions {
  onStatusChange?: (status: string) => void;
}

export async function fetchServerQuota(): Promise<AiQuotaInfo> {
  return apiGet<AiQuotaInfo>('/api/quota');
}

// --- 1. Complete & Unabridged Official Textbook Syllabus Loader ---
export async function generateSyllabusAi(
  params: {
    board: string;
    classYear: string;
    stream: string;
    medium: string;
    subject: string;
    forceRefresh?: boolean;
    consumeQuota?: boolean;
  },
  options?: GeminiCallOptions
): Promise<{
  chapters: Array<{ title: string; weightageHint: string; estimatedHours: number }>;
  cached?: boolean;
  quota?: AiQuotaInfo;
}> {
  return apiPost<{
    chapters: Array<{ title: string; weightageHint: string; estimatedHours: number }>;
    cached?: boolean;
    quota?: AiQuotaInfo;
  }>('/api/ai/syllabus', params, { onStatusChange: options?.onStatusChange });
}

// --- 2. Chat with NightOwl Buddy (Server-Backed + 8s AbortController + 12-Msg Memory + Name Personalization) ---
export async function chatWithNightOwlAi(
  params: {
    userMessage: string;
    history: OwlChatMessage[];
    board: string;
    classYear: string;
    stream: string;
    medium: string;
    studentName?: string;
    uiLanguage: UiLanguage;
    activeSubjects: string[];
  },
  options?: GeminiCallOptions
): Promise<{
  reply: string;
  calculationChecked: boolean;
  followUpSuggestions: string[];
  quota?: AiQuotaInfo;
}> {
  const cleanMessage = params.userMessage.trim();
  if (!cleanMessage) {
    throw new Error('Please type a question for NightOwl.');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 8000);

  try {
    options?.onStatusChange?.('Thinking...');
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        ...params,
        history: params.history.slice(-12),
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('NightOwl server returned an unexpected response. Please try again.');
    }

    const data = (await res.json()) as {
      reply?: string;
      calculationChecked?: boolean;
      followUpSuggestions?: string[];
      quota?: AiQuotaInfo;
      error?: string;
    };

    if (!res.ok || !data.reply) {
      throw new Error(data.error || `NightOwl could not reply (${res.status}).`);
    }

    return {
      reply: data.reply,
      calculationChecked: Boolean(data.calculationChecked),
      followUpSuggestions: Array.isArray(data.followUpSuggestions)
        ? data.followUpSuggestions.slice(0, 3)
        : [],
      quota: data.quota,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('NightOwl timed out after 8 seconds. Please try again!');
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

// --- 3. Mock Test Generator ---
export async function generateMockTestAi(
  params: {
    board: string;
    classYear: string;
    stream: string;
    medium: string;
    subject: string;
    chapterScope: string;
    batch: number;
    excludeTopics?: string[];
  },
  options?: GeminiCallOptions
): Promise<{ questions: MockQuestion[]; cached?: boolean; quota?: AiQuotaInfo }> {
  return apiPost<{ questions: MockQuestion[]; cached?: boolean; quota?: AiQuotaInfo }>(
    '/api/ai/mock-test',
    params,
    { onStatusChange: options?.onStatusChange }
  );
}

// --- 4. High-Frequency PYQ Bank ---
export async function generatePyqsAi(
  params: {
    board: string;
    classYear: string;
    stream: string;
    medium: string;
    subject: string;
    chapterScope: string;
    batch: number;
    excludeTopics?: string[];
  },
  options?: GeminiCallOptions
): Promise<{ pyqs: PyqItem[]; cached?: boolean; quota?: AiQuotaInfo }> {
  return apiPost<{ pyqs: PyqItem[]; cached?: boolean; quota?: AiQuotaInfo }>(
    '/api/ai/pyqs',
    params,
    { onStatusChange: options?.onStatusChange }
  );
}

// --- 5. Theory Answer Evaluator ---
export async function evaluateTheoryAnswerAi(
  params: {
    board: string;
    classYear: string;
    subject: string;
    question: string;
    maxMarks: number;
    markingPoints: string[];
    modelAnswer: string;
    studentAnswer: string;
  },
  options?: GeminiCallOptions
): Promise<{ evaluation: TheoryEvaluationResult; quota?: AiQuotaInfo }> {
  return apiPost<{ evaluation: TheoryEvaluationResult; quota?: AiQuotaInfo }>(
    '/api/ai/evaluate-theory',
    params,
    { onStatusChange: options?.onStatusChange }
  );
}

// --- 6. Notes-to-Flashcard & Quiz Maker ---
export async function generateNotesToQuizAi(
  params: {
    notes: string;
    difficulty: 'Easy' | 'Medium' | 'Hard';
    medium: string;
    title: string;
  },
  options?: GeminiCallOptions
): Promise<{
  deck: {
    deckTitle: string;
    flashcards: Array<{ id: string; front: string; back: string; hint?: string }>;
    mcqs: StudyDeck['mcqs'];
  };
  quota?: AiQuotaInfo;
}> {
  return apiPost<{
    deck: {
      deckTitle: string;
      flashcards: Array<{ id: string; front: string; back: string; hint?: string }>;
      mcqs: StudyDeck['mcqs'];
    };
    quota?: AiQuotaInfo;
  }>('/api/ai/notes-to-quiz', params, { onStatusChange: options?.onStatusChange });
}

// --- 7A. Camera & PDF Doubt Solver (Pass 1) ---
export async function solveDoubtPass1Ai(
  params: {
    board: string;
    classYear: string;
    stream: string;
    medium: string;
    questionText: string;
    extractedPdfText: string;
    imageBase64: string;
    imageMimeType: string;
  },
  options?: GeminiCallOptions
): Promise<{
  solution: {
    detectedQuestion: string;
    subjectHint: string;
    keyFormula: string;
    steps: string[];
    finalAnswer: string;
  };
  quota?: AiQuotaInfo;
}> {
  return apiPost<{
    solution: {
      detectedQuestion: string;
      subjectHint: string;
      keyFormula: string;
      steps: string[];
      finalAnswer: string;
    };
    quota?: AiQuotaInfo;
  }>('/api/ai/doubt-solve', params, { onStatusChange: options?.onStatusChange });
}

// --- 7B. Camera & PDF Doubt Solver (Pass 2 Audit) ---
export async function verifyDoubtPass2Ai(
  params: {
    board: string;
    classYear: string;
    stream: string;
    detectedQuestion: string;
    keyFormula: string;
    pass1Steps: string[];
    pass1Answer: string;
    questionText: string;
    extractedPdfText: string;
    imageBase64: string;
    imageMimeType: string;
  },
  options?: GeminiCallOptions
): Promise<{
  verification: {
    verificationStatus: DoubtSolution['verificationStatus'];
    checks: DoubtStepCheck[];
    finalSteps: string[];
    finalAnswer: string;
    correctionNote: string;
    confidenceNote: string;
  };
}> {
  return apiPost<{
    verification: {
      verificationStatus: DoubtSolution['verificationStatus'];
      checks: DoubtStepCheck[];
      finalSteps: string[];
      finalAnswer: string;
      correctionNote: string;
      confidenceNote: string;
    };
  }>('/api/ai/doubt-verify', params, { onStatusChange: options?.onStatusChange });
}

// --- 8. Textbook Index / PDF Chapter Verifier ---
export async function verifySyllabusIndexAi(
  params: {
    board: string;
    classYear: string;
    stream: string;
    medium: string;
    subject: string;
    currentChapters: Array<{ title: string } | string>;
    extractedPdfText: string;
    imageBase64: string;
    imageMimeType: string;
    customNotes: string;
  },
  options?: GeminiCallOptions
): Promise<{ verification: TextbookVerificationResult; quota?: AiQuotaInfo }> {
  return apiPost<{ verification: TextbookVerificationResult; quota?: AiQuotaInfo }>(
    '/api/ai/verify-syllabus-index',
    params,
    { onStatusChange: options?.onStatusChange }
  );
}
