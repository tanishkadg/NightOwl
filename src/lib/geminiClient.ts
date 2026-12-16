import type {
  AiQuotaInfo,
  DoubtSolution,
  DoubtStepCheck,
  MockQuestion,
  PyqItem,
  StudyDeck,
  TextbookVerificationResult,
  TheoryEvaluationResult,
} from '../types/nightowl';

const DAILY_AI_LIMIT = 8;
const LOCAL_QUOTA_KEY = 'nightowl_daily_quota_v1';
const GEMINI_REST_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const PRIMARY_MODEL_TIMEOUT_MS = 6000;
const MULTIMODAL_PRIMARY_TIMEOUT_MS = 10000;
const FALLBACK_MODEL_TIMEOUT_MS = 12000;

const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-3-flash-preview',
  'gemini-4-hydrogen',
];

const unsupportedModelsSessionCache = new Set<string>();

const LATEX_SYSTEM_RULE = `
CRITICAL FORMATTING RULES:
1. Format ALL mathematical, chemical, physics, and statistical expressions, symbols, fractions, square roots, integrals, powers, subscripts, Greek letters, chemical equations, and matrices in valid LaTeX using $...$ for inline math and $$...$$ for display equations. Always wrap every math expression in MCQ options, questions, flashcards, and explanations with $...$ or $$...$$.
2. Never write broken unicode math approximations (like "x^2 + sqrt(3)/2" or "H2SO4" without LaTeX when scientific notation is clearer—use "$x^2 + \\frac{\\sqrt{3}}{2}$" and "$\\text{H}_2\\text{SO}_4$").
3. Inside JSON strings, escape backslashes properly (e.g., "\\\\frac{a}{b}", "\\\\theta", "\\\\sqrt{x}", "\\\\begin{bmatrix} 1 & 2 \\\\\\\\ 3 & 4 \\\\end{bmatrix}").
4. For Indian currency in Commerce, Accountancy, Economics, and Maths word problems, ALWAYS use the Indian Rupee symbol ₹ (e.g., "₹50,000", "₹1,250") as plain text outside $...$ math delimiters—never replace ₹ with $ and never place raw ₹ inside math mode (use "\\\\text{₹}" only when an equation strictly contains currency).
5. Tailor terminology, question difficulty, and marking style strictly to the requested Board/State, Class/Year, Stream, and Medium.`;

export interface GeminiCallOptions {
  onStatusChange?: (status: string) => void;
  primaryTimeoutMs?: number;
}

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getGeminiApiKey(): string {
  const viteKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_GEMINI_API_KEY || '').trim()
      : '';
  const fallbackKey =
    typeof process !== 'undefined' && process.env?.GEMINI_API_KEY
      ? String(process.env.GEMINI_API_KEY).trim()
      : '';
  const key = viteKey || fallbackKey;
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return '';
  }
  return key;
}

export function getLocalQuota(): AiQuotaInfo {
  const today = getTodayKey();
  try {
    const raw = localStorage.getItem(LOCAL_QUOTA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { date?: string; used?: number };
      if (parsed.date === today) {
        const used = Math.max(0, Number(parsed.used) || 0);
        return {
          used,
          remaining: Math.max(0, DAILY_AI_LIMIT - used),
          limit: DAILY_AI_LIMIT,
        };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { used: 0, remaining: DAILY_AI_LIMIT, limit: DAILY_AI_LIMIT };
}

export function consumeLocalQuota(): AiQuotaInfo {
  const today = getTodayKey();
  const current = getLocalQuota();
  const nextUsed = current.used + 1;
  try {
    localStorage.setItem(LOCAL_QUOTA_KEY, JSON.stringify({ date: today, used: nextUsed }));
  } catch {
    // Ignore storage errors
  }
  return {
    used: nextUsed,
    remaining: Math.max(0, DAILY_AI_LIMIT - nextUsed),
    limit: DAILY_AI_LIMIT,
  };
}

function shouldFallbackToNextModel(status: number, message: string): boolean {
  if (status === 404 || status === 429 || status === 503 || status === 504 || status === 500) {
    return true;
  }
  const lower = message.toLowerCase();
  return (
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('not found') ||
    lower.includes('not_found') ||
    lower.includes('not supported') ||
    lower.includes('overloaded') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit')
  );
}

function extractJsonText(rawText: string): string {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }
  return trimmed;
}

async function fetchGeminiModelJson<T>(
  apiKey: string,
  model: string,
  parts: GeminiPart[],
  systemInstruction: string,
  schema: Record<string, unknown>,
  timeoutMs: number
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `${GEMINI_REST_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: `${systemInstruction}\n${LATEX_SYSTEM_RULE}` }],
        },
        contents: [
          {
            role: 'user',
            parts,
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      }),
    });

    const rawBody = await response.text();
    let parsedBody: Record<string, unknown> | null = null;
    try {
      parsedBody = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      parsedBody = null;
    }

    if (!response.ok) {
      const apiErrObj = parsedBody?.error as { message?: string; status?: string } | undefined;
      const errMessage = apiErrObj?.message || `Gemini API returned HTTP ${response.status}`;
      const error = new Error(errMessage) as Error & { status?: number };
      error.status = response.status;
      if (response.status === 404) {
        unsupportedModelsSessionCache.add(model);
      }
      throw error;
    }

    const candidates = (parsedBody?.candidates || []) as Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
    const textOutput = candidates[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();

    if (!textOutput) {
      throw new Error('Empty response received from Gemini API.');
    }

    return JSON.parse(extractJsonText(textOutput)) as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      const timeoutErr = new Error(`MODEL_TIMEOUT_${timeoutMs}MS`) as Error & { status?: number };
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function callGeminiDirectJson<T>(
  parts: GeminiPart[],
  systemInstruction: string,
  schema: Record<string, unknown>,
  options?: GeminiCallOptions
): Promise<T> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      'Missing VITE_GEMINI_API_KEY. Add VITE_GEMINI_API_KEY to your Vercel Environment Variables (or .env) and redeploy.'
    );
  }

  const candidateModels = FALLBACK_MODELS.filter((m) => !unsupportedModelsSessionCache.has(m));
  const modelsToTry = candidateModels.length > 0 ? candidateModels : FALLBACK_MODELS;
  let lastError: unknown = null;

  for (let pass = 0; pass < 2; pass++) {
    for (let idx = 0; idx < modelsToTry.length; idx++) {
      const model = modelsToTry[idx];
      const timeoutMs =
        idx === 0
          ? options?.primaryTimeoutMs ?? PRIMARY_MODEL_TIMEOUT_MS
          : FALLBACK_MODEL_TIMEOUT_MS;
      try {
        return await fetchGeminiModelJson<T>(
          apiKey,
          model,
          parts,
          systemInstruction,
          schema,
          timeoutMs
        );
      } catch (err) {
        lastError = err;
        const status =
          err && typeof err === 'object' && 'status' in err
            ? Number((err as { status?: number }).status) || 0
            : 0;
        const msg = err instanceof Error ? err.message : String(err);

        if (status === 400 && msg.toLowerCase().includes('api key')) {
          throw new Error('Invalid Gemini API key. Check VITE_GEMINI_API_KEY in your environment variables.');
        }

        if (shouldFallbackToNextModel(status, msg)) {
          if (idx === 0 && modelsToTry.length > 1) {
            options?.onStatusChange?.('Switching to backup Gemini model...');
          }
          continue;
        }
        throw err;
      }
    }

    if (pass === 0) {
      options?.onStatusChange?.('Retrying Gemini API...');
      await new Promise((resolve) => window.setTimeout(resolve, 1200));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Gemini servers are temporarily busy. Please try again in a moment.');
}

// --- 1. Syllabus Loader ---
export async function generateSyllabusAi(
  params: {
    board: string;
    classYear: string;
    stream: string;
    medium: string;
    subject: string;
  },
  options?: GeminiCallOptions
): Promise<{
  chapters: Array<{ title: string; weightageHint: string; estimatedHours: number }>;
  quota: AiQuotaInfo;
}> {
  const schema = {
    type: 'object',
    properties: {
      chapters: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            weightageHint: { type: 'string' },
            estimatedHours: { type: 'number' },
          },
          required: ['title', 'weightageHint', 'estimatedHours'],
        },
      },
    },
    required: ['chapters'],
  };

  const prompt = `Generate the official, accurate chapter/unit list for:
Board/University: ${params.board}
Class/Year: ${params.classYear}
Stream: ${params.stream}
Medium: ${params.medium}
Subject: ${params.subject}

Return 10 to 16 realistic syllabus chapters in sequential curriculum order. Keep titles concise and authentic to ${params.board} (${params.medium} medium if applicable, or clear standard terminology). Include realistic exam weightage hint (e.g. "High Weightage · ~8 Marks") and estimated study hours (1.5 to 6).`;

  const result = await callGeminiDirectJson<{
    chapters: Array<{ title: string; weightageHint: string; estimatedHours: number }>;
  }>(
    [{ text: prompt }],
    'You are an expert Indian school board and university curriculum specialist.',
    schema,
    options
  );

  const quota = consumeLocalQuota();
  return { chapters: result.chapters || [], quota };
}

// --- 2. Mock Test Generator ---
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
): Promise<{ questions: MockQuestion[]; quota: AiQuotaInfo }> {
  const schema = {
    type: 'object',
    properties: {
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            type: { type: 'string' },
            marks: { type: 'integer' },
            chapter: { type: 'string' },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctOptionIndex: { type: 'integer' },
            markingPoints: { type: 'array', items: { type: 'string' } },
            modelAnswer: { type: 'string' },
            explanation: { type: 'string' },
          },
          required: ['id', 'type', 'marks', 'chapter', 'question', 'modelAnswer', 'explanation'],
        },
      },
    },
    required: ['questions'],
  };

  const isFollowup = params.batch > 1;
  const excludeClause =
    Array.isArray(params.excludeTopics) && params.excludeTopics.length > 0
      ? `\nAvoid repeating these already-asked questions: ${params.excludeTopics.slice(0, 10).join(' | ')}`
      : '';

  const prompt = `Create a fast, high-yield board-pattern mock test batch (${isFollowup ? '5 fresh questions' : '6 crisp questions'}) for:
Board/University: ${params.board} | Class/Year: ${params.classYear} | Stream: ${params.stream} | Medium: ${params.medium} | Subject: ${params.subject} | Scope: ${params.chapterScope}

Generate exactly ${isFollowup ? '5 questions (2 MCQs of 1M + 3 Theory questions of 2M, 3M, 5M)' : '6 crisp questions (3 MCQs of 1M + 3 Theory questions of 2M, 3M, 5M)'}:
- MCQs (type: "mcq", marks: 1): 4 options, valid correctOptionIndex (0-3), concise 1-2 line step-by-step explanation.
- Theory (type: "theory"): 2–4 concise markingPoints and a crisp step-by-step modelAnswer.
Keep answers concise and high-yield. Use unique IDs prefixed with b${params.batch}_. Wrap all math in $...$ or $$...$$ LaTeX, and use ₹ cleanly for Indian currency.${excludeClause}`;

  const result = await callGeminiDirectJson<{ questions: MockQuestion[] }>(
    [{ text: prompt }],
    'You are a senior board paper setter and examiner.',
    schema,
    options
  );

  const normalized = (result.questions || []).map((q, idx) => ({
    ...q,
    id: q.id || `b${params.batch}_q${idx + 1}`,
    type: (q.type === 'mcq' ? 'mcq' : 'theory') as 'mcq' | 'theory',
  }));

  const quota = consumeLocalQuota();
  return { questions: normalized, quota };
}

// --- 3. High-Frequency PYQ Bank ---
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
): Promise<{ pyqs: PyqItem[]; quota: AiQuotaInfo }> {
  const schema = {
    type: 'object',
    properties: {
      pyqs: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            type: { type: 'string' },
            marks: { type: 'integer' },
            chapter: { type: 'string' },
            frequencyTag: { type: 'string' },
            yearsAppeared: { type: 'string' },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctOptionIndex: { type: 'integer' },
            modelAnswer: { type: 'string' },
            examinerTip: { type: 'string' },
          },
          required: [
            'id',
            'type',
            'marks',
            'chapter',
            'frequencyTag',
            'yearsAppeared',
            'question',
            'modelAnswer',
            'examinerTip',
          ],
        },
      },
    },
    required: ['pyqs'],
  };

  const isFollowup = params.batch > 1;
  const excludeClause =
    Array.isArray(params.excludeTopics) && params.excludeTopics.length > 0
      ? `\nAvoid repeating these already-listed PYQs: ${params.excludeTopics.slice(0, 10).join(' | ')}`
      : '';

  const prompt = `Curate ${isFollowup ? '5 fresh high-frequency' : '6 crisp, high-frequency'} Previous Year Questions (PYQs) frequently repeated in:
Board/University: ${params.board} | Class/Year: ${params.classYear} | Stream: ${params.stream} | Medium: ${params.medium} | Subject: ${params.subject} | Scope: ${params.chapterScope}

Include ${isFollowup ? '2 MCQs (1M) + 3 repeated Theory/Numerical questions (2M, 3M, 5M)' : '3 MCQs (1M) + 3 repeated Theory/Numerical questions (2M, 3M, 5M)'}.
Keep each modelAnswer step-by-step and concise, include frequencyTag, yearsAppeared, and a 1-line examinerTip. Use unique IDs prefixed with pyq_b${params.batch}_. Wrap all math in $...$ or $$...$$ LaTeX, and use ₹ cleanly for Indian currency.${excludeClause}`;

  const result = await callGeminiDirectJson<{ pyqs: PyqItem[] }>(
    [{ text: prompt }],
    'You are an experienced exam analyst specializing in Indian board & university PYQ trends.',
    schema,
    options
  );

  const normalized = (result.pyqs || []).map((p, idx) => ({
    ...p,
    id: p.id || `pyq_b${params.batch}_${idx + 1}`,
    type: (p.type === 'mcq' ? 'mcq' : 'theory') as 'mcq' | 'theory',
  }));

  const quota = consumeLocalQuota();
  return { pyqs: normalized, quota };
}

// --- 4. Theory Answer Evaluator ---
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
): Promise<{ evaluation: TheoryEvaluationResult; quota: AiQuotaInfo }> {
  const schema = {
    type: 'object',
    properties: {
      awardedMarks: { type: 'number' },
      maxMarks: { type: 'number' },
      isMastered: { type: 'boolean' },
      matchedPoints: { type: 'array', items: { type: 'string' } },
      missedPoints: { type: 'array', items: { type: 'string' } },
      feedback: { type: 'string' },
      improvedModelAnswer: { type: 'string' },
    },
    required: [
      'awardedMarks',
      'maxMarks',
      'isMastered',
      'matchedPoints',
      'missedPoints',
      'feedback',
      'improvedModelAnswer',
    ],
  };

  const prompt = `Evaluate this student's subjective exam answer strictly against ${params.board} (${params.classYear}, ${params.subject}) board marking scheme:
Question (${params.maxMarks} Marks): ${params.question}
Expected Marking Points: ${JSON.stringify(params.markingPoints)}
Reference Model Answer: ${params.modelAnswer}
Student's Answer: ${params.studentAnswer.slice(0, 3000)}

Give fair partial step marking out of ${params.maxMarks}. List exact matchedPoints and missedPoints (formulas, units, keywords, steps). Mark isMastered true only if awardedMarks >= ${Math.max(1, params.maxMarks * 0.8)}. Use $...$ LaTeX for any math/chemical symbols.`;

  const evaluation = await callGeminiDirectJson<TheoryEvaluationResult>(
    [{ text: prompt }],
    'You are an encouraging yet precise board exam answer evaluator.',
    schema,
    options
  );

  const quota = consumeLocalQuota();
  return { evaluation, quota };
}

// --- 5. Notes-to-Flashcard & Quiz Maker ---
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
  quota: AiQuotaInfo;
}> {
  const trimmedNotes = params.notes.trim().split(/\s+/).slice(0, 4000).join(' ');

  const schema = {
    type: 'object',
    properties: {
      deckTitle: { type: 'string' },
      flashcards: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            front: { type: 'string' },
            back: { type: 'string' },
            hint: { type: 'string' },
          },
          required: ['id', 'front', 'back'],
        },
      },
      mcqs: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctOptionIndex: { type: 'integer' },
            explanation: { type: 'string' },
          },
          required: ['id', 'question', 'options', 'correctOptionIndex', 'explanation'],
        },
      },
    },
    required: ['deckTitle', 'flashcards', 'mcqs'],
  };

  const prompt = `Convert these student notes into a study deck at ${params.difficulty} difficulty (${params.medium} language preference):
Suggested Title: ${params.title}
Notes:
"""
${trimmedNotes}
"""

Generate:
- 8 high-yield Q&A flashcards (concise front question/concept, clear back answer, optional quick memory hint).
- 6 4-option MCQs testing conceptual understanding from these notes, with correctOptionIndex (0-3) and step-by-step explanation.
Use $...$ / $$...$$ LaTeX for all math, science, and statistical notation.`;

  const deck = await callGeminiDirectJson<{
    deckTitle: string;
    flashcards: Array<{ id: string; front: string; back: string; hint?: string }>;
    mcqs: StudyDeck['mcqs'];
  }>(
    [{ text: prompt }],
    'You are an expert study coach converting raw notes into high-retention active recall cards and MCQs.',
    schema,
    options
  );

  const quota = consumeLocalQuota();
  return { deck, quota };
}

// --- 6A. Camera & PDF Doubt Solver (Pass 1) ---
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
  quota: AiQuotaInfo;
}> {
  const schema = {
    type: 'object',
    properties: {
      detectedQuestion: { type: 'string' },
      subjectHint: { type: 'string' },
      keyFormula: { type: 'string' },
      steps: { type: 'array', items: { type: 'string' } },
      finalAnswer: { type: 'string' },
    },
    required: ['detectedQuestion', 'subjectHint', 'keyFormula', 'steps', 'finalAnswer'],
  };

  const promptText = `You are helping a ${params.classYear} ${params.stream} student (${params.board}, ${params.medium} medium) solve a doubt from an uploaded photo/PDF or typed prompt.
${params.questionText ? `Student's note/question prompt: ${params.questionText}` : ''}
${params.extractedPdfText ? `Extracted PDF text:\n"""\n${params.extractedPdfText.slice(0, 8000)}\n"""` : ''}

Instructions:
1. Extract and state the exact question clearly in detectedQuestion (if there is a diagram/image, describe given values accurately).
2. State the keyFormula or core rule used (with $...$ LaTeX).
3. Write clear, numbered step-by-step calculations in steps (each step formatted cleanly with $...$ KaTeX math and ₹ outside math mode for currency).
4. State the exact finalAnswer (with units/direction if applicable).`;

  const parts: GeminiPart[] = params.imageBase64
    ? [
        {
          inlineData: {
            mimeType: params.imageMimeType || 'image/jpeg',
            data: params.imageBase64,
          },
        },
        { text: promptText },
      ]
    : [{ text: promptText }];

  const solution = await callGeminiDirectJson<{
    detectedQuestion: string;
    subjectHint: string;
    keyFormula: string;
    steps: string[];
    finalAnswer: string;
  }>(
    parts,
    'You are a patient, crystal-clear subject tutor solving textbook and exam questions step-by-step with rigorous math accuracy.',
    schema,
    {
      ...options,
      primaryTimeoutMs: params.imageBase64 ? MULTIMODAL_PRIMARY_TIMEOUT_MS : PRIMARY_MODEL_TIMEOUT_MS,
    }
  );

  const quota = consumeLocalQuota();
  return { solution, quota };
}

// --- 6B. Camera & PDF Doubt Solver (Pass 2 Audit) ---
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
  const schema = {
    type: 'object',
    properties: {
      verificationStatus: {
        type: 'string',
        enum: ['double-verified', 'corrected-and-verified', 'needs-review'],
      },
      checks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            stepCheck: { type: 'string' },
            passed: { type: 'boolean' },
          },
          required: ['stepCheck', 'passed'],
        },
      },
      finalSteps: { type: 'array', items: { type: 'string' } },
      finalAnswer: { type: 'string' },
      correctionNote: { type: 'string' },
      confidenceNote: { type: 'string' },
    },
    required: [
      'verificationStatus',
      'checks',
      'finalSteps',
      'finalAnswer',
      'correctionNote',
      'confidenceNote',
    ],
  };

  const promptText = `PASS 2 INDEPENDENT AUDIT (${params.board}, ${params.classYear}, ${params.stream}):
Re-verify every single arithmetic operation, algebraic sign, substitution, formula, and unit for the problem below.
If an image or PDF text is attached, also verify that no digit, sign, exponent, or MCQ/sub-part requirement was misread.

Detected Question: ${params.detectedQuestion}
${params.questionText ? `Student clue: ${params.questionText}` : ''}
${params.extractedPdfText ? `PDF text excerpt:\n${params.extractedPdfText.slice(0, 3500)}` : ''}
Key Formula: ${params.keyFormula}
Proposed Pass 1 Steps: ${JSON.stringify(params.pass1Steps)}
Proposed Pass 1 Final Answer: ${params.pass1Answer}

Rules:
- Recompute the solution independently (or substitute back / sanity-check units and boundary values).
- Provide 3 to 5 concise audit checks in "checks" (e.g., "Given values match image/text", "Formula & sign convention checked", "Arithmetic & simplification verified", "Units / rounding verified").
- If everything is 100% accurate, set verificationStatus to "double-verified" and keep finalSteps/finalAnswer clean.
- If you catch ANY mistake in Pass 1 (even a sign, arithmetic slip, or missing unit), FIX it in finalSteps and finalAnswer, set verificationStatus to "corrected-and-verified", and explain clearly in correctionNote.
- Use "needs-review" only if the uploaded image/text is too blurry or missing information to be certain.`;

  const parts: GeminiPart[] = params.imageBase64
    ? [
        {
          inlineData: {
            mimeType: params.imageMimeType || 'image/jpeg',
            data: params.imageBase64,
          },
        },
        { text: promptText },
      ]
    : [{ text: promptText }];

  const verification = await callGeminiDirectJson<{
    verificationStatus: DoubtSolution['verificationStatus'];
    checks: DoubtStepCheck[];
    finalSteps: string[];
    finalAnswer: string;
    correctionNote: string;
    confidenceNote: string;
  }>(
    parts,
    'You are an ultra-strict mathematics and science exam checker auditing a solution for calculation, sign, and unit errors.',
    schema,
    {
      ...options,
      primaryTimeoutMs: params.imageBase64 ? MULTIMODAL_PRIMARY_TIMEOUT_MS : PRIMARY_MODEL_TIMEOUT_MS,
    }
  );

  return { verification };
}

// --- 7. Textbook Index / PDF Chapter Verifier ---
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
): Promise<{ verification: TextbookVerificationResult; quota: AiQuotaInfo }> {
  const schema = {
    type: 'object',
    properties: {
      detectedBookTitle: { type: 'string' },
      matchedCount: { type: 'integer' },
      missingFromApp: { type: 'array', items: { type: 'string' } },
      extraInApp: { type: 'array', items: { type: 'string' } },
      summary: { type: 'string' },
      verifiedChapters: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            weightageHint: { type: 'string' },
            estimatedHours: { type: 'number' },
            verifiedFromTextbook: { type: 'boolean' },
          },
          required: ['title', 'weightageHint', 'estimatedHours', 'verifiedFromTextbook'],
        },
      },
    },
    required: [
      'detectedBookTitle',
      'matchedCount',
      'missingFromApp',
      'extraInApp',
      'summary',
      'verifiedChapters',
    ],
  };

  const existingTitles = params.currentChapters
    .map((c) => (typeof c === 'string' ? c : c?.title || ''))
    .filter(Boolean);

  const promptText = `Verify and fix the chapter list for:
Board: ${params.board} | Class/Year: ${params.classYear} | Stream: ${params.stream} | Medium: ${params.medium} | Subject: ${params.subject}

Current App Chapters: ${JSON.stringify(existingTitles)}
${params.customNotes ? `Student Note: ${params.customNotes}` : ''}
${params.extractedPdfText ? `Extracted Textbook PDF / Index Text:\n"""\n${params.extractedPdfText.slice(0, 12000)}\n"""` : ''}

Instructions:
1. Read the Table of Contents / chapter headings from the attached textbook index image and/or extracted PDF text.
2. Compare against Current App Chapters:
   - Count how many chapters match (matchedCount).
   - List chapters present in the textbook index that were missing or misnamed in Current App Chapters (missingFromApp).
   - List deleted/extra chapters that appeared in Current App Chapters but NOT in the uploaded textbook (extraInApp).
3. Produce the clean, ordered verifiedChapters array matching the real textbook (keeping realistic board weightageHint and estimatedHours 1.5 to 6).
4. Write a concise, friendly 1-2 line summary explaining what matched or got fixed.`;

  const parts: GeminiPart[] = params.imageBase64
    ? [
        {
          inlineData: {
            mimeType: params.imageMimeType || 'image/jpeg',
            data: params.imageBase64,
          },
        },
        { text: promptText },
      ]
    : [{ text: promptText }];

  const verification = await callGeminiDirectJson<TextbookVerificationResult>(
    parts,
    'You are an Indian school board textbook and syllabus verification specialist.',
    schema,
    {
      ...options,
      primaryTimeoutMs: params.imageBase64 ? MULTIMODAL_PRIMARY_TIMEOUT_MS : PRIMARY_MODEL_TIMEOUT_MS,
    }
  );

  const quota = consumeLocalQuota();
  return { verification, quota };
}
