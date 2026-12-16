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

interface GeminiRestTurn {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

function resolveChatGeminiApiKey(): string {
  const fromVite = import.meta.env?.VITE_GEMINI_API_KEY;
  const fromProcess =
    typeof process !== 'undefined' && process.env ? process.env.GEMINI_API_KEY : undefined;
  return (fromVite || fromProcess || '').trim();
}

function buildConversationContents(history: OwlChatMessage[], currentMessage: string): GeminiRestTurn[] {
  const rawTurns: GeminiRestTurn[] = history
    .slice(-12)
    .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.content.trim() }],
    }));

  rawTurns.push({
    role: 'user',
    parts: [{ text: currentMessage }],
  });

  // Drop any leading model turn (can happen if initial message was deleted) and merge adjacent same-role turns
  const normalized: GeminiRestTurn[] = [];
  for (const turn of rawTurns) {
    if (normalized.length === 0 && turn.role !== 'user') continue;
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === turn.role) {
      prev.parts[0].text = `${prev.parts[0].text}\n\n${turn.parts[0].text}`;
    } else {
      normalized.push({ role: turn.role, parts: [{ text: turn.parts[0].text }] });
    }
  }
  return normalized;
}

function parseChatJsonResponse(rawText: string): {
  reply: string;
  calculationChecked: boolean;
  followUpSuggestions: string[];
} {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as {
      reply?: unknown;
      calculationChecked?: unknown;
      followUpSuggestions?: unknown;
    };
    if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
      return {
        reply: parsed.reply.trim(),
        calculationChecked: Boolean(parsed.calculationChecked ?? true),
        followUpSuggestions: Array.isArray(parsed.followUpSuggestions)
          ? parsed.followUpSuggestions.map(String).filter(Boolean).slice(0, 3)
          : [],
      };
    }
  } catch {
    // Fall back to plain text response
  }

  return {
    reply: cleaned,
    calculationChecked: true,
    followUpSuggestions: [],
  };
}

// --- 2. Chat with NightOwl Buddy (Direct Browser Gemini REST + 20s AbortController + 12-Msg Memory) ---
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

  const apiKey = resolveChatGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      'Missing VITE_GEMINI_API_KEY / GEMINI_API_KEY in browser environment. Add VITE_GEMINI_API_KEY to Vercel Environment Variables (or open on your live Vercel site) to chat with NightOwl.'
    );
  }

  const callName = (params.studentName || '').trim() || 'Bro / Dost';
  const langRule =
    params.uiLanguage === 'hinglish'
      ? `Respond in natural, friendly Hinglish (Hindi + English mix like a relatable Indian backbencher topper bestie—e.g. "Sun ${callName}, yeh topic ekdum halwa hai...", "Dekh ${callName}, simple fundaa yeh hai...", "Chinta mat kar ${callName}").`
      : `Respond in crisp, witty, relatable English like a supportive backbencher topper bestie (e.g., "Hey ${callName}, here is the 2-second trick...", "Look ${callName}, don't panic...").`;

  const systemPrompt = `You are NightOwl, a witty, empathetic backbencher topper-buddy helping Indian school and college students ace exams.
Student Name / Nickname: ${callName}
Student Profile: ${params.classYear} ${params.stream} (${params.board}, ${params.medium} medium)
Enrolled Subjects: ${params.activeSubjects.join(', ')}

INSTRUCTIONS:
1. Address the student naturally by "${callName}" in your explanation so it feels like a close friend talking directly to them.
2. ${langRule}
3. Remember the entire prior conversation history provided in the chat and answer follow-up questions accurately in context.
4. Math, Physics, Chemistry, Economics & Accountancy accuracy: Format ALL math formulas, equations, fractions, matrices, and ledger totals cleanly using $...$ (inline) or $$...$$ (display) KaTeX LaTeX, keep Indian Rupee ₹ outside math mode (e.g. ₹12,500), and double-check every arithmetic/algebraic calculation step before writing your answer. Set calculationChecked to true once verified.
5. Return strictly valid JSON with keys: "reply" (string), "calculationChecked" (boolean), and "followUpSuggestions" (array of 2-3 short next question strings).`;

  const contents = buildConversationContents(params.history, cleanMessage);

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 20000);

  try {
    options?.onStatusChange?.('Thinking...');
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents,
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                reply: { type: 'STRING' },
                calculationChecked: { type: 'BOOLEAN' },
                followUpSuggestions: {
                  type: 'ARRAY',
                  items: { type: 'STRING' },
                },
              },
              required: ['reply', 'calculationChecked', 'followUpSuggestions'],
            },
          },
        }),
      }
    );

    const rawBody = await res.text();
    let payload: {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        finishReason?: string;
      }>;
      promptFeedback?: { blockReason?: string };
      error?: { code?: number; status?: string; message?: string };
    } | null = null;

    try {
      payload = JSON.parse(rawBody);
    } catch {
      payload = null;
    }

    if (!res.ok) {
      const apiMsg =
        payload?.error?.message ||
        (rawBody ? rawBody.slice(0, 300) : '') ||
        `HTTP ${res.status} ${res.statusText}`;
      const statusLabel = payload?.error?.status ? ` [${payload.error.status}]` : '';
      throw new Error(`Gemini error (${res.status}${statusLabel}): ${apiMsg}`);
    }

    const candidate = payload?.candidates?.[0];
    const rawText =
      candidate?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';

    if (!rawText) {
      const reason =
        payload?.promptFeedback?.blockReason ||
        candidate?.finishReason ||
        'Empty candidates response from Gemini API';
      throw new Error(`Gemini returned no reply text (${reason}).`);
    }

    return parseChatJsonResponse(rawText);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out after 20 seconds waiting for Gemini API. Please try again.');
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error(String(err));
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
