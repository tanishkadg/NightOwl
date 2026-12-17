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

export const FALLBACK_MODELS = [
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3-flash-preview',
] as const;

const PER_MODEL_TIMEOUT_MS = 30000;
const GROQ_FALLBACK_MODEL = 'llama-3.3-70b-versatile';
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const DAILY_AI_LIMIT = 25;
const LOCAL_QUOTA_KEY = 'nightowl_daily_quota_v1';

const LATEX_SYSTEM_RULE = `
CRITICAL FORMATTING RULES:
1. Format ALL mathematical, chemical, physics, and statistical expressions, symbols, fractions, square roots, integrals, powers, subscripts, Greek letters, chemical equations, and matrices in valid LaTeX using $...$ for inline math and $$...$$ for display equations. Always wrap every math expression in MCQ options, questions, flashcards, and explanations with $...$ or $$...$$.
2. Never write broken unicode math approximations (like "x^2 + sqrt(3)/2" or "H2SO4" without LaTeX when scientific notation is clearer—use "$x^2 + \\frac{\\sqrt{3}}{2}$" and "$\\text{H}_2\\text{SO}_4$").
3. Inside JSON strings, escape backslashes properly (e.g., "\\\\frac{a}{b}", "\\\\theta", "\\\\sqrt{x}", "\\\\begin{bmatrix} 1 & 2 \\\\\\\\ 3 & 4 \\\\end{bmatrix}").
4. For Indian currency in Commerce, Accountancy, Economics, and Maths word problems, ALWAYS use the Indian Rupee symbol ₹ (e.g., "₹50,000", "₹1,250") as plain text outside $...$ math delimiters—never replace ₹ with $ and never place raw ₹ inside math mode (use "\\\\text{₹}" only when an equation strictly contains currency).
5. Tailor terminology, question difficulty, and marking style strictly to the requested Board/State, Class/Year, Stream, and Medium.`;

// --- Local Quota Helpers ---
function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function getLocalQuota(): AiQuotaInfo {
  try {
    const raw = localStorage.getItem(LOCAL_QUOTA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { date?: string; used?: number };
      if (parsed.date === todayStr()) {
        const used = Math.max(0, Number(parsed.used) || 0);
        return { used, remaining: Math.max(0, DAILY_AI_LIMIT - used), limit: DAILY_AI_LIMIT };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { used: 0, remaining: DAILY_AI_LIMIT, limit: DAILY_AI_LIMIT };
}

function consumeLocalQuota(): AiQuotaInfo {
  const current = getLocalQuota();
  const nextUsed = current.used + 1;
  try {
    localStorage.setItem(LOCAL_QUOTA_KEY, JSON.stringify({ date: todayStr(), used: nextUsed }));
  } catch {
    // Ignore storage errors
  }
  return {
    used: nextUsed,
    remaining: Math.max(0, DAILY_AI_LIMIT - nextUsed),
    limit: DAILY_AI_LIMIT,
  };
}

function assertQuotaAvailable(actionLabel = 'fresh AI generations'): void {
  const q = getLocalQuota();
  if (q.remaining <= 0) {
    throw new Error(
      `Daily limit of ${DAILY_AI_LIMIT} ${actionLabel} reached on this browser. Previously cached sets & Mistake Vault remain unlimited!`
    );
  }
}

export async function fetchServerQuota(): Promise<AiQuotaInfo> {
  return Promise.resolve(getLocalQuota());
}

// --- Shared Direct Browser Gemini Caller With Automatic Model + Groq Fallback ---
export interface GeminiRestPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface GeminiRestContent {
  role: 'user' | 'model';
  parts: GeminiRestPart[];
}

export interface GeminiRestPayload {
  systemInstruction?: {
    parts: Array<{ text: string }>;
  };
  contents: GeminiRestContent[];
  generationConfig?: {
    responseMimeType?: string;
    responseSchema?: Record<string, unknown>;
    temperature?: number;
  };
}

function resolveBrowserGeminiApiKey(): string {
  const fromVite = import.meta.env?.VITE_GEMINI_API_KEY;
  const fromProcess =
    typeof process !== 'undefined' && process.env ? process.env.GEMINI_API_KEY : undefined;
  return (fromVite || fromProcess || '').trim();
}

function resolveBrowserGroqApiKey(): string {
  return (import.meta.env?.VITE_GROQ_API_KEY || '').trim();
}

async function callGroqFallback(
  payload: GeminiRestPayload,
  groqApiKey: string,
  options?: GeminiCallOptions
): Promise<string> {
  options?.onStatusChange?.('Switching to Groq instant backup...');

  const wantsJson = payload.generationConfig?.responseMimeType === 'application/json';
  const baseSystemText = (payload.systemInstruction?.parts || [])
    .map((p) => p.text || '')
    .filter(Boolean)
    .join('\n\n')
    .trim();

  const schemaClause =
    wantsJson && payload.generationConfig?.responseSchema
      ? `\n\nReturn strictly valid JSON (no markdown fences) matching this JSON schema:\n${JSON.stringify(payload.generationConfig.responseSchema)}`
      : wantsJson
        ? '\n\nReturn strictly valid JSON output.'
        : '';

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  const fullSystem = `${baseSystemText}${schemaClause}`.trim();
  if (fullSystem) {
    messages.push({ role: 'system', content: fullSystem });
  }

  let hasImageOnlyTurn = false;
  for (const turn of payload.contents) {
    const textContent = (turn.parts || [])
      .map((p) => p.text || '')
      .filter(Boolean)
      .join('\n\n')
      .trim();
    const hadInlineData = (turn.parts || []).some((p) => Boolean(p.inlineData?.data));
    if (textContent) {
      messages.push({
        role: turn.role === 'model' ? 'assistant' : 'user',
        content: textContent,
      });
    } else if (hadInlineData) {
      hasImageOnlyTurn = true;
    }
  }

  if (messages.filter((m) => m.role === 'user').length === 0) {
    if (hasImageOnlyTurn) {
      throw new Error('Image upload requires Gemini Vision, which is currently unavailable. Please try again in a moment.');
    }
    throw new Error('No prompt content provided for Groq fallback.');
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), PER_MODEL_TIMEOUT_MS);

  try {
    const body: Record<string, unknown> = {
      model: GROQ_FALLBACK_MODEL,
      messages,
      temperature: payload.generationConfig?.temperature ?? 0.4,
    };
    if (wantsJson) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(GROQ_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${groqApiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify(body),
    });

    const rawBody = await res.text();
    let parsed: {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    } | null = null;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const errMsg = parsed?.error?.message || rawBody.slice(0, 250) || `HTTP ${res.status}`;
      throw new Error(`Groq fallback error (${res.status}): ${errMsg}`);
    }

    const text = parsed?.choices?.[0]?.message?.content?.trim() || '';
    if (!text) {
      throw new Error('Groq returned an empty response.');
    }
    return text;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Groq backup timed out after 30 seconds. Please try again.');
    }
    throw err instanceof Error ? err : new Error(String(err));
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function callGeminiWithFallback(
  payload: GeminiRestPayload,
  options?: GeminiCallOptions
): Promise<string> {
  const apiKey = resolveBrowserGeminiApiKey();
  const groqApiKey = resolveBrowserGroqApiKey();

  if (!apiKey && !groqApiKey) {
    throw new Error(
      'Missing VITE_GEMINI_API_KEY / GEMINI_API_KEY in browser environment. Add VITE_GEMINI_API_KEY in Vercel Environment Variables and redeploy.'
    );
  }

  let lastError: Error | null = null;

  if (apiKey) {
    for (let i = 0; i < FALLBACK_MODELS.length; i++) {
      const model = FALLBACK_MODELS[i];
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), PER_MODEL_TIMEOUT_MS);

      try {
        if (i > 0) {
          options?.onStatusChange?.('Switching to backup model...');
        }

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            signal: controller.signal,
            body: JSON.stringify(payload),
          }
        );

        const rawBody = await res.text();
        let parsed: {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
            finishReason?: string;
          }>;
          promptFeedback?: { blockReason?: string };
          error?: { code?: number; status?: string; message?: string };
        } | null = null;

        try {
          parsed = JSON.parse(rawBody);
        } catch {
          parsed = null;
        }

        if (!res.ok) {
          const apiMsg =
            parsed?.error?.message ||
            (rawBody ? rawBody.slice(0, 300) : '') ||
            `HTTP ${res.status} ${res.statusText}`;
          const statusLabel = parsed?.error?.status ? ` [${parsed.error.status}]` : '';
          lastError = new Error(`Gemini error (${res.status}${statusLabel}): ${apiMsg}`);

          // Immediately catch 503, 429, or 404 and silently try the next model in the fallback list
          if (res.status === 503 || res.status === 429 || res.status === 404) {
            continue;
          }
          if (groqApiKey) {
            break;
          }
          throw lastError;
        }

        const candidate = parsed?.candidates?.[0];
        const rawText =
          candidate?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .trim() || '';

        if (!rawText) {
          const reason =
            parsed?.promptFeedback?.blockReason ||
            candidate?.finishReason ||
            'Empty response from Gemini API';
          lastError = new Error(`Gemini returned no reply text (${reason}).`);
          if (groqApiKey) {
            continue;
          }
          throw lastError;
        }

        return rawText;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          lastError = new Error(
            `Model ${model} timed out after 30 seconds. Trying backup model...`
          );
          if (i < FALLBACK_MODELS.length - 1 || groqApiKey) {
            continue;
          }
          throw new Error(
            'All Gemini models timed out after 30s each on this connection. Please try again.'
          );
        }
        if (err instanceof TypeError) {
          // Network-level glitch: try next model or surface if last
          lastError = err;
          continue;
        }
        if (groqApiKey) {
          lastError = err instanceof Error ? err : new Error(String(err));
          break;
        }
        if (err instanceof Error) {
          throw err;
        }
        throw new Error(String(err));
      } finally {
        window.clearTimeout(timeoutId);
      }
    }
  }

  if (groqApiKey) {
    return callGroqFallback(payload, groqApiKey, options);
  }

  throw lastError || new Error('All Gemini models are currently unavailable. Please try again.');
}

function stripJsonFences(rawText: string): string {
  return rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

async function callGeminiJsonWithFallback<T>(
  payload: GeminiRestPayload,
  options?: GeminiCallOptions
): Promise<T> {
  const raw = await callGeminiWithFallback(payload, options);
  const cleaned = stripJsonFences(raw);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // Fall through to error
      }
    }
    throw new Error('Gemini returned malformed JSON output. Please try again.');
  }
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
  const cleanSubject = params.subject.trim();
  if (cleanSubject.length < 2) {
    throw new Error('Please enter a valid subject name.');
  }
  if (params.consumeQuota !== false) {
    assertQuotaAvailable('fresh syllabus fetches');
  }

  options?.onStatusChange?.('Fetching complete official textbook chapters...');

  const prompt = `Provide the COMPLETE, UNABRIDGED official textbook Table of Contents / chapter list from Chapter 1 all the way to the VERY FINAL chapter for:
Board/University: ${params.board}
Class/Year: ${params.classYear}
Stream: ${params.stream}
Medium: ${params.medium}
Subject: ${cleanSubject}

CRITICAL SYLLABUS COMPLETENESS RULES:
1. List EVERY SINGLE CHAPTER from Chapter 1 to the final chapter of the official ${params.board} textbook (such as NCERT Part 1 + Part 2 combined, Maharashtra State Board Balbharati / eBalbharati textbook, ICSE/ISC, or state board official book).
2. NEVER summarize, skip, merge, or cut off at 5 chapters—include ALL chapters (typically 10 to 26+ chapters depending on the official book, including Part 1 & Part 2 or Prose + Poetry + Grammar/Writing sections if a language textbook).
3. Keep each chapter title exact and authentic in sequential textbook order without numbering prefixes like "1." (the UI numbers them automatically).
4. Include realistic board exam weightageHint (e.g. "High Weightage · ~8 Marks") and estimatedHours (1.5 to 6).`;

  const result = await callGeminiJsonWithFallback<{
    chapters: Array<{ title: string; weightageHint: string; estimatedHours: number }>;
  }>(
    {
      systemInstruction: {
        parts: [
          {
            text: `You are an authoritative Indian NCERT, Maharashtra Balbharati, ICSE, State Board, and University textbook index specialist who always returns 100% complete, unabridged chapter lists.\n${LATEX_SYSTEM_RULE}`,
          },
        ],
      },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            chapters: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING' },
                  weightageHint: { type: 'STRING' },
                  estimatedHours: { type: 'NUMBER' },
                },
                required: ['title', 'weightageHint', 'estimatedHours'],
              },
            },
          },
          required: ['chapters'],
        },
      },
    },
    options
  );

  const cleanedChapters = (result.chapters || [])
    .map((ch) => ({
      title: String(ch.title || '').replace(/^\d+[.)]\s*/, '').trim(),
      weightageHint: ch.weightageHint || 'Board Weightage',
      estimatedHours: Number(ch.estimatedHours) || 3,
    }))
    .filter((ch) => ch.title.length > 0);

  const quota = params.consumeQuota === false ? getLocalQuota() : consumeLocalQuota();
  return { chapters: cleanedChapters, cached: false, quota };
}

// --- 2. Chat with NightOwl Buddy (25s Timeout + Model Fallback + 12-Msg Memory) ---
function buildConversationContents(
  history: OwlChatMessage[],
  currentMessage: string
): GeminiRestContent[] {
  const rawTurns: GeminiRestContent[] = history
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

  // Drop leading model turn if initial message was deleted and merge adjacent same-role turns
  const normalized: GeminiRestContent[] = [];
  for (const turn of rawTurns) {
    if (normalized.length === 0 && turn.role !== 'user') continue;
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === turn.role && prev.parts[0]?.text && turn.parts[0]?.text) {
      prev.parts[0].text = `${prev.parts[0].text}\n\n${turn.parts[0].text}`;
    } else {
      normalized.push({ role: turn.role, parts: [{ text: turn.parts[0]?.text || '' }] });
    }
  }
  return normalized;
}

function parseChatJsonResponse(rawText: string): {
  reply: string;
  calculationChecked: boolean;
  followUpSuggestions: string[];
} {
  const cleaned = stripJsonFences(rawText);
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
    // Fall back to plain text reply
  }

  return {
    reply: cleaned,
    calculationChecked: true,
    followUpSuggestions: [],
  };
}

export async function chatWithNightOwlAi(
  params: {
    userMessage: string;
    history: OwlChatMessage[];
    board: string;
    classYear: string;
    stream: string;
    medium: string;
    studentName?: string;
    detailMode?: 'short' | 'detailed';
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

  const callName = (params.studentName || '').trim() || 'Bro / Dost';
  const detailMode = params.detailMode === 'detailed' ? 'detailed' : 'short';
  const langRule =
    params.uiLanguage === 'hinglish'
      ? `Respond in natural, friendly Hinglish (Hindi + English mix like a relatable Indian backbencher topper bestie).`
      : `Respond in crisp, witty, relatable English like a supportive backbencher topper bestie.`;
  const lengthRule =
    detailMode === 'detailed'
      ? 'DETAILED MODE: Provide a thorough, board-exam-ready explanation covering intuition, formulas, full worked steps, edge tips, and visual tables/diagrams where helpful.'
      : 'SHORT MODE: Keep replies super crisp, punchy, and concise (roughly 70–150 words unless a numerical, table, or diagram strictly needs extra lines) so replies arrive fast in 2–5 seconds on 4G.';

  const systemPrompt = `You are NightOwl, a witty, empathetic backbencher topper-buddy helping Indian school and college students ace exams.
Student Name / Nickname: ${callName}
Student Profile: ${params.classYear} ${params.stream} (${params.board}, ${params.medium} medium)
Enrolled Subjects: ${params.activeSubjects.join(', ')}

INSTRUCTIONS:
1. NAME USAGE (OCCASIONAL ONLY): Use the student's name ("${callName}") only occasionally—maybe once in a brief friendly greeting or closing every few messages. Do NOT repeat "${callName}" in every sentence or every reply; jump straight to helping clearly.
2. ${langRule}
3. ${lengthRule}
4. Remember the prior conversation history provided in the chat and answer follow-up questions accurately in context.
5. STEP-BY-STEP MATH FORMATTING: Put EVERY single math/calculation step on its OWN separate line with a blank line before it, formatted like:
   **Step 1:** ...

   **Step 2:** ...

   Never cram multiple steps onto the same line! Format ALL math symbols, fractions, integrals, matrices, and equations cleanly with $...$ (inline) or $$...$$ (display) KaTeX LaTeX, keep Indian Rupee ₹ outside math mode (e.g. ₹12,500), and double-check every arithmetic step before replying. Set calculationChecked to true once verified.
6. ACCOUNTANCY / BOOK-KEEPING (BK) TABLES: For Journal Entries, Ledger Accounts, Cash Book, Trial Balance, Profit & Loss, Balance Sheet, or BRS, ALWAYS format accounts as clean Markdown pipe tables (e.g., | Date / Particulars | L.F. | Debit (₹) | Credit (₹) | with | --- | --- | ---: | ---: | separator row) so they render as proper bordered tables.
7. SCIENCE & ECONOMICS DIAGRAMS / GRAPHS: When explaining Physics, Chemistry, Biology, or Economics concepts that benefit from a diagram or graph (Supply/Demand curves, PPF, Cost/Revenue curves, Ray optics, Circuits, Free Body Diagrams, Cell/Neuron/Heart schematics, Molecular structures), include ONE clean, self-contained inline <svg viewBox="0 0 360 220" xmlns="http://www.w3.org/2000/svg">...</svg> directly inside "reply" (NOT inside markdown code fences) using high-contrast strokes/labels (#facc15, #38bdf8, #34d399, currentColor), clear axes/arrows, and readable labels.
8. Return strictly valid JSON with keys: "reply" (string), "calculationChecked" (boolean), and "followUpSuggestions" (array of 2-3 short next question strings).`;

  const contents = buildConversationContents(params.history, cleanMessage);

  options?.onStatusChange?.('Thinking...');
  const rawText = await callGeminiWithFallback(
    {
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
    },
    options
  );

  return {
    ...parseChatJsonResponse(rawText),
    quota: getLocalQuota(),
  };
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
  const cleanSubject = params.subject.trim();
  if (cleanSubject.length < 2) {
    throw new Error('Please select or enter a subject.');
  }
  assertQuotaAvailable('fresh mock test generations');

  options?.onStatusChange?.('Generating your board-pattern mock paper...');
  const batchNum = Math.max(1, Number(params.batch) || 1);
  const isFollowup = batchNum > 1;
  const excludeClause =
    Array.isArray(params.excludeTopics) && params.excludeTopics.length > 0
      ? `\nAvoid repeating these already-asked questions: ${params.excludeTopics.slice(0, 10).join(' | ')}`
      : '';

  const prompt = `Create a fast, high-yield board-pattern mock test batch (${isFollowup ? '5 fresh questions' : '6 crisp questions'}) for:
Board/University: ${params.board} | Class/Year: ${params.classYear} | Stream: ${params.stream} | Medium: ${params.medium} | Subject: ${cleanSubject} | Scope: ${params.chapterScope || 'Full Syllabus'}

Generate exactly ${isFollowup ? '5 questions (2 MCQs of 1M + 3 Theory questions of 2M, 3M, 5M)' : '6 crisp questions (3 MCQs of 1M + 3 Theory questions of 2M, 3M, 5M)'}:
- MCQs (type: "mcq", marks: 1): 4 options, valid correctOptionIndex (0-3), concise 1-2 line step-by-step explanation.
- Theory (type: "theory"): 2–4 concise markingPoints and a crisp step-by-step modelAnswer.
Keep answers concise and high-yield. Use unique IDs prefixed with b${batchNum}_. Wrap all math in $...$ or $$...$$ LaTeX, and use ₹ cleanly for Indian currency.${excludeClause}`;

  const result = await callGeminiJsonWithFallback<{ questions: MockQuestion[] }>(
    {
      systemInstruction: {
        parts: [{ text: `You are a senior board paper setter and examiner.\n${LATEX_SYSTEM_RULE}` }],
      },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            questions: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  id: { type: 'STRING' },
                  type: { type: 'STRING' },
                  marks: { type: 'INTEGER' },
                  chapter: { type: 'STRING' },
                  question: { type: 'STRING' },
                  options: { type: 'ARRAY', items: { type: 'STRING' } },
                  correctOptionIndex: { type: 'INTEGER' },
                  markingPoints: { type: 'ARRAY', items: { type: 'STRING' } },
                  modelAnswer: { type: 'STRING' },
                  explanation: { type: 'STRING' },
                },
                required: ['id', 'type', 'marks', 'chapter', 'question', 'modelAnswer', 'explanation'],
              },
            },
          },
          required: ['questions'],
        },
      },
    },
    options
  );

  const questions: MockQuestion[] = (result.questions || []).map((q, idx) => ({
    ...q,
    id: q.id || `b${batchNum}_q_${Date.now()}_${idx}`,
    type: q.type === 'theory' ? 'theory' : 'mcq',
    marks: Number(q.marks) || 1,
  }));

  const quota = consumeLocalQuota();
  return { questions, cached: false, quota };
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
  const cleanSubject = params.subject.trim();
  if (cleanSubject.length < 2) {
    throw new Error('Please select or enter a subject.');
  }
  assertQuotaAvailable('fresh PYQ generations');

  options?.onStatusChange?.('Loading repeated PYQs...');
  const batchNum = Math.max(1, Number(params.batch) || 1);
  const isFollowup = batchNum > 1;
  const excludeClause =
    Array.isArray(params.excludeTopics) && params.excludeTopics.length > 0
      ? `\nAvoid repeating these already-listed PYQs: ${params.excludeTopics.slice(0, 10).join(' | ')}`
      : '';

  const prompt = `Curate ${isFollowup ? '5 fresh high-frequency' : '6 crisp, high-frequency'} Previous Year Questions (PYQs) frequently repeated in:
Board/University: ${params.board} | Class/Year: ${params.classYear} | Stream: ${params.stream} | Medium: ${params.medium} | Subject: ${cleanSubject} | Scope: ${params.chapterScope || 'Full Syllabus'}

Include ${isFollowup ? '2 MCQs (1M) + 3 repeated Theory/Numerical questions (2M, 3M, 5M)' : '3 MCQs (1M) + 3 repeated Theory/Numerical questions (2M, 3M, 5M)'}.
Keep each modelAnswer step-by-step and concise, include frequencyTag, yearsAppeared, and a 1-line examinerTip. Use unique IDs prefixed with pyq_b${batchNum}_. Wrap all math in $...$ or $$...$$ LaTeX, and use ₹ cleanly for Indian currency.${excludeClause}`;

  const result = await callGeminiJsonWithFallback<{ pyqs: PyqItem[] }>(
    {
      systemInstruction: {
        parts: [
          {
            text: `You are an experienced exam analyst specializing in Indian board & university PYQ trends.\n${LATEX_SYSTEM_RULE}`,
          },
        ],
      },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            pyqs: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  id: { type: 'STRING' },
                  type: { type: 'STRING' },
                  marks: { type: 'INTEGER' },
                  chapter: { type: 'STRING' },
                  frequencyTag: { type: 'STRING' },
                  yearsAppeared: { type: 'STRING' },
                  question: { type: 'STRING' },
                  options: { type: 'ARRAY', items: { type: 'STRING' } },
                  correctOptionIndex: { type: 'INTEGER' },
                  modelAnswer: { type: 'STRING' },
                  examinerTip: { type: 'STRING' },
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
        },
      },
    },
    options
  );

  const pyqs: PyqItem[] = (result.pyqs || []).map((p, idx) => ({
    ...p,
    id: p.id || `pyq_b${batchNum}_${Date.now()}_${idx}`,
    type: p.type === 'theory' ? 'theory' : 'mcq',
    marks: Number(p.marks) || 1,
  }));

  const quota = consumeLocalQuota();
  return { pyqs, cached: false, quota };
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
  if (!params.studentAnswer || params.studentAnswer.trim().length < 5) {
    throw new Error('Please write a short answer before requesting AI evaluation.');
  }
  assertQuotaAvailable('AI answer evaluations');

  options?.onStatusChange?.('Checking your answer against board marking points...');

  const prompt = `Evaluate this student's subjective exam answer strictly against ${params.board} (${params.classYear}, ${params.subject}) board marking scheme:
Question (${params.maxMarks} Marks): ${params.question}
Expected Marking Points: ${JSON.stringify(params.markingPoints)}
Reference Model Answer: ${params.modelAnswer}
Student's Answer: ${params.studentAnswer.slice(0, 3000)}

Give fair partial step marking out of ${params.maxMarks}. List exact matchedPoints and missedPoints (formulas, units, keywords, steps). Mark isMastered true only if awardedMarks >= ${Math.max(1, params.maxMarks * 0.8)}. Use $...$ LaTeX for any math/chemical symbols.`;

  const evaluation = await callGeminiJsonWithFallback<TheoryEvaluationResult>(
    {
      systemInstruction: {
        parts: [{ text: `You are an encouraging yet precise board exam answer evaluator.\n${LATEX_SYSTEM_RULE}` }],
      },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            awardedMarks: { type: 'NUMBER' },
            maxMarks: { type: 'NUMBER' },
            isMastered: { type: 'BOOLEAN' },
            matchedPoints: { type: 'ARRAY', items: { type: 'STRING' } },
            missedPoints: { type: 'ARRAY', items: { type: 'STRING' } },
            feedback: { type: 'STRING' },
            improvedModelAnswer: { type: 'STRING' },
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
        },
      },
    },
    options
  );

  const quota = consumeLocalQuota();
  return { evaluation, quota };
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
  if (!params.notes || params.notes.trim().length < 40) {
    throw new Error('Please paste at least 40 characters of study notes.');
  }
  assertQuotaAvailable('flashcard & quiz generations');

  options?.onStatusChange?.('Turning your notes into flashcards & MCQs...');
  const trimmedNotes = params.notes.trim().split(/\s+/).slice(0, 4000).join(' ');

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

  const deck = await callGeminiJsonWithFallback<{
    deckTitle: string;
    flashcards: Array<{ id: string; front: string; back: string; hint?: string }>;
    mcqs: StudyDeck['mcqs'];
  }>(
    {
      systemInstruction: {
        parts: [
          {
            text: `You are an expert study coach converting raw notes into high-retention active recall cards and MCQs.\n${LATEX_SYSTEM_RULE}`,
          },
        ],
      },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            deckTitle: { type: 'STRING' },
            flashcards: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  id: { type: 'STRING' },
                  front: { type: 'STRING' },
                  back: { type: 'STRING' },
                  hint: { type: 'STRING' },
                },
                required: ['id', 'front', 'back'],
              },
            },
            mcqs: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  id: { type: 'STRING' },
                  question: { type: 'STRING' },
                  options: { type: 'ARRAY', items: { type: 'STRING' } },
                  correctOptionIndex: { type: 'INTEGER' },
                  explanation: { type: 'STRING' },
                },
                required: ['id', 'question', 'options', 'correctOptionIndex', 'explanation'],
              },
            },
          },
          required: ['deckTitle', 'flashcards', 'mcqs'],
        },
      },
    },
    options
  );

  const quota = consumeLocalQuota();
  return { deck, quota };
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
  const cleanQuestion = params.questionText.trim();
  const cleanPdfText = params.extractedPdfText.trim().slice(0, 8000);
  const cleanImage = params.imageBase64.trim();

  if (!cleanImage && cleanPdfText.length < 5 && cleanQuestion.length < 4) {
    throw new Error('Please upload a photo/PDF or type your question first.');
  }
  assertQuotaAvailable('fresh doubt solves');

  options?.onStatusChange?.('Pass 1/2: Solving step-by-step...');

  const promptText = `You are helping a ${params.classYear} ${params.stream} student (${params.board}, ${params.medium} medium) solve a doubt from an uploaded photo/PDF or typed prompt.
${cleanQuestion ? `Student's note/question prompt: ${cleanQuestion}` : ''}
${cleanPdfText ? `Extracted PDF text:\n"""\n${cleanPdfText}\n"""` : ''}

Instructions:
1. Extract and state the exact question clearly in detectedQuestion (if there is a diagram/image, describe given values accurately).
2. State the keyFormula or core rule used (with $...$ LaTeX).
3. Write clear, numbered step-by-step calculations in steps (each step formatted cleanly with $...$ KaTeX math and ₹ outside math mode for currency).
4. State the exact finalAnswer (with units/direction if applicable).`;

  const parts: GeminiRestPart[] = cleanImage
    ? [
        {
          inlineData: {
            mimeType: params.imageMimeType || 'image/jpeg',
            data: cleanImage,
          },
        },
        { text: promptText },
      ]
    : [{ text: promptText }];

  const solution = await callGeminiJsonWithFallback<{
    detectedQuestion: string;
    subjectHint: string;
    keyFormula: string;
    steps: string[];
    finalAnswer: string;
  }>(
    {
      systemInstruction: {
        parts: [
          {
            text: `You are a patient, crystal-clear subject tutor solving textbook and exam questions step-by-step with rigorous math accuracy.\n${LATEX_SYSTEM_RULE}`,
          },
        ],
      },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            detectedQuestion: { type: 'STRING' },
            subjectHint: { type: 'STRING' },
            keyFormula: { type: 'STRING' },
            steps: { type: 'ARRAY', items: { type: 'STRING' } },
            finalAnswer: { type: 'STRING' },
          },
          required: ['detectedQuestion', 'subjectHint', 'keyFormula', 'steps', 'finalAnswer'],
        },
      },
    },
    options
  );

  const quota = consumeLocalQuota();
  return { solution, quota };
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
  if (!params.detectedQuestion && !params.pass1Answer) {
    throw new Error('Missing Pass 1 solution to verify.');
  }

  options?.onStatusChange?.('Pass 2/2: Double-verifying every step...');
  const cleanImage = params.imageBase64.trim();
  const cleanPdfText = params.extractedPdfText.trim().slice(0, 6000);

  const promptText = `PASS 2 INDEPENDENT AUDIT (${params.board}, ${params.classYear}, ${params.stream}):
Re-verify every single arithmetic operation, algebraic sign, substitution, formula, and unit for the problem below.
If an image or PDF text is attached, also verify that no digit, sign, exponent, or MCQ/sub-part requirement was misread.

Detected Question: ${params.detectedQuestion}
${params.questionText ? `Student clue: ${params.questionText}` : ''}
${cleanPdfText ? `PDF text excerpt:\n${cleanPdfText.slice(0, 3500)}` : ''}
Key Formula: ${params.keyFormula}
Proposed Pass 1 Steps: ${JSON.stringify(params.pass1Steps)}
Proposed Pass 1 Final Answer: ${params.pass1Answer}

Rules:
- Recompute the solution independently (or substitute back / sanity-check units and boundary values).
- Provide 3 to 5 concise audit checks in "checks" (e.g., "Given values match image/text", "Formula & sign convention checked", "Arithmetic & simplification verified", "Units / rounding verified").
- If everything is 100% accurate, set verificationStatus to "double-verified" and keep finalSteps/finalAnswer clean.
- If you catch ANY mistake in Pass 1 (even a sign, arithmetic slip, or missing unit), FIX it in finalSteps and finalAnswer, set verificationStatus to "corrected-and-verified", and explain clearly in correctionNote.
- Use "needs-review" only if the uploaded image/text is too blurry or missing information to be certain.`;

  const parts: GeminiRestPart[] = cleanImage
    ? [
        {
          inlineData: {
            mimeType: params.imageMimeType || 'image/jpeg',
            data: cleanImage,
          },
        },
        { text: promptText },
      ]
    : [{ text: promptText }];

  const verification = await callGeminiJsonWithFallback<{
    verificationStatus: DoubtSolution['verificationStatus'];
    checks: DoubtStepCheck[];
    finalSteps: string[];
    finalAnswer: string;
    correctionNote: string;
    confidenceNote: string;
  }>(
    {
      systemInstruction: {
        parts: [
          {
            text: `You are an ultra-strict mathematics and science exam checker auditing a solution for calculation, sign, and unit errors.\n${LATEX_SYSTEM_RULE}`,
          },
        ],
      },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            verificationStatus: {
              type: 'STRING',
              enum: ['double-verified', 'corrected-and-verified', 'needs-review'],
            },
            checks: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  stepCheck: { type: 'STRING' },
                  passed: { type: 'BOOLEAN' },
                },
                required: ['stepCheck', 'passed'],
              },
            },
            finalSteps: { type: 'ARRAY', items: { type: 'STRING' } },
            finalAnswer: { type: 'STRING' },
            correctionNote: { type: 'STRING' },
            confidenceNote: { type: 'STRING' },
          },
          required: [
            'verificationStatus',
            'checks',
            'finalSteps',
            'finalAnswer',
            'correctionNote',
            'confidenceNote',
          ],
        },
      },
    },
    options
  );

  return { verification };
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
  const cleanSubject = params.subject.trim();
  const cleanPdfText = params.extractedPdfText.trim().slice(0, 12000);
  const cleanImage = params.imageBase64.trim();
  const cleanNotes = params.customNotes.trim();

  if (cleanSubject.length < 2) {
    throw new Error('Please select a subject to verify.');
  }
  if (!cleanImage && cleanPdfText.length < 15 && cleanNotes.length < 10) {
    throw new Error('Please upload a textbook PDF or Table of Contents / Index photo (or paste the index text).');
  }
  assertQuotaAvailable('textbook verification checks');

  options?.onStatusChange?.('Matching chapters with your uploaded textbook...');

  const existingTitles = Array.isArray(params.currentChapters)
    ? params.currentChapters
        .map((c) => (typeof c === 'string' ? c : c?.title || ''))
        .filter(Boolean)
    : [];

  const promptText = `Verify and fix the chapter list for:
Board: ${params.board} | Class/Year: ${params.classYear} | Stream: ${params.stream} | Medium: ${params.medium} | Subject: ${cleanSubject}

Current App Chapters: ${JSON.stringify(existingTitles)}
${cleanNotes ? `Student Note: ${cleanNotes}` : ''}
${cleanPdfText ? `Extracted Textbook PDF / Index Text:\n"""\n${cleanPdfText}\n"""` : ''}

Instructions:
1. Read the Table of Contents / chapter headings from the attached textbook index image and/or extracted PDF text.
2. Compare against Current App Chapters:
   - Count how many chapters match (matchedCount).
   - List chapters present in the textbook index that were missing or misnamed in Current App Chapters (missingFromApp).
   - List deleted/extra chapters that appeared in Current App Chapters but NOT in the uploaded textbook (extraInApp).
3. Produce the clean, ordered verifiedChapters array matching the real textbook (keeping realistic board weightageHint and estimatedHours 1.5 to 6).
4. Write a concise, friendly 1-2 line summary explaining what matched or got fixed.`;

  const parts: GeminiRestPart[] = cleanImage
    ? [
        {
          inlineData: {
            mimeType: params.imageMimeType || 'image/jpeg',
            data: cleanImage,
          },
        },
        { text: promptText },
      ]
    : [{ text: promptText }];

  const verification = await callGeminiJsonWithFallback<TextbookVerificationResult>(
    {
      systemInstruction: {
        parts: [
          {
            text: `You are an Indian school board textbook and syllabus verification specialist.\n${LATEX_SYSTEM_RULE}`,
          },
        ],
      },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            detectedBookTitle: { type: 'STRING' },
            matchedCount: { type: 'INTEGER' },
            missingFromApp: { type: 'ARRAY', items: { type: 'STRING' } },
            extraInApp: { type: 'ARRAY', items: { type: 'STRING' } },
            summary: { type: 'STRING' },
            verifiedChapters: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING' },
                  weightageHint: { type: 'STRING' },
                  estimatedHours: { type: 'NUMBER' },
                  verifiedFromTextbook: { type: 'BOOLEAN' },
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
        },
      },
    },
    options
  );

  const quota = consumeLocalQuota();
  return { verification, quota };
}
