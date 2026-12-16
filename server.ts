import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

const app = express();
const PORT = 3000;
const DAILY_AI_LIMIT = 25;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));

// --- Clients ---
const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const supabaseAdmin: SupabaseClient | null =
  supabaseUrl && supabaseServiceKey && !supabaseUrl.includes('your-project-ref')
    ? createClient(supabaseUrl, supabaseServiceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

// --- In-memory Zero-Cost Fallback Caches & Rate Limiter ---
const memoryCache = new Map<string, { data: unknown; updatedAt: number }>();
const memoryQuota = new Map<string, { date: string; count: number }>();

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getClientRateKey(req: Request): string {
  const clientId = String(req.header('x-nightowl-client') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  const ip = (req.ip || req.socket.remoteAddress || 'unknown').replace(/[^a-zA-Z0-9:._-]/g, '');
  return `${ip}::${clientId || 'anon'}`;
}

async function getRemainingQuota(rateKey: string): Promise<{ remaining: number; used: number; limit: number }> {
  const date = todayKey();
  if (supabaseAdmin) {
    try {
      const { data } = await supabaseAdmin
        .from('ai_rate_limits')
        .select('request_count')
        .eq('rate_key', rateKey)
        .eq('usage_date', date)
        .maybeSingle();
      const used = Number(data?.request_count || 0);
      return { remaining: Math.max(0, DAILY_AI_LIMIT - used), used, limit: DAILY_AI_LIMIT };
    } catch {
      // Fall through to memory quota
    }
  }
  const entry = memoryQuota.get(rateKey);
  const used = entry && entry.date === date ? entry.count : 0;
  return { remaining: Math.max(0, DAILY_AI_LIMIT - used), used, limit: DAILY_AI_LIMIT };
}

async function consumeAiQuota(rateKey: string): Promise<{ allowed: boolean; remaining: number; used: number }> {
  const date = todayKey();
  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin.rpc('increment_ai_rate_limit', {
        p_rate_key: rateKey,
        p_limit: DAILY_AI_LIMIT,
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        const row = data[0] as { allowed: boolean; current_count: number; remaining: number };
        return { allowed: row.allowed, remaining: row.remaining, used: row.current_count };
      }
    } catch {
      // Fall through to memory quota
    }
  }

  const current = memoryQuota.get(rateKey);
  const used = current && current.date === date ? current.count : 0;
  if (used >= DAILY_AI_LIMIT) {
    return { allowed: false, remaining: 0, used };
  }
  const nextCount = used + 1;
  memoryQuota.set(rateKey, { date, count: nextCount });
  return { allowed: true, remaining: DAILY_AI_LIMIT - nextCount, used: nextCount };
}

function makeCacheKey(parts: string[]): string {
  return parts.map((p) => p.trim().toLowerCase().replace(/\s+/g, '_')).join('__');
}

async function readSharedCache<T>(
  table: 'syllabus_cache' | 'mock_test_cache' | 'pyq_cache',
  cacheKey: string,
  payloadColumn: string
): Promise<{ data: T; source: 'memory' | 'supabase' } | null> {
  const mem = memoryCache.get(`${table}:${cacheKey}`);
  if (mem) {
    return { data: mem.data as T, source: 'memory' };
  }
  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin
        .from(table)
        .select(`${payloadColumn}, hit_count`)
        .eq('cache_key', cacheKey)
        .maybeSingle();
      const row = data as unknown as Record<string, unknown> | null;
      if (!error && row && row[payloadColumn]) {
        const payload = row[payloadColumn] as T;
        memoryCache.set(`${table}:${cacheKey}`, { data: payload, updatedAt: Date.now() });
        void supabaseAdmin
          .from(table)
          .update({ hit_count: Number(row.hit_count || 1) + 1 })
          .eq('cache_key', cacheKey);
        return { data: payload, source: 'supabase' };
      }
    } catch {
      // Ignore cache read error
    }
  }
  return null;
}

async function writeSharedCache(
  table: 'syllabus_cache' | 'mock_test_cache' | 'pyq_cache',
  row: Record<string, unknown>
): Promise<void> {
  const cacheKey = String(row.cache_key);
  const payloadKey = table === 'syllabus_cache' ? 'chapters' : table === 'mock_test_cache' ? 'questions' : 'pyqs';
  memoryCache.set(`${table}:${cacheKey}`, { data: row[payloadKey], updatedAt: Date.now() });

  if (supabaseAdmin) {
    try {
      await supabaseAdmin.from(table).upsert(
        {
          ...row,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'cache_key' }
      );
    } catch {
      // Non-fatal cache write failure
    }
  }
}

const LATEX_SYSTEM_RULE = `
CRITICAL FORMATTING RULES:
1. Format ALL mathematical, chemical, physics, and statistical expressions, symbols, fractions, square roots, integrals, powers, subscripts, Greek letters, chemical equations, and matrices in valid LaTeX using $...$ for inline math and $$...$$ for display equations. Always wrap every math expression in MCQ options, questions, flashcards, and explanations with $...$ or $$...$$.
2. Never write broken unicode math approximations (like "x^2 + sqrt(3)/2" or "H2SO4" without LaTeX when scientific notation is clearer—use "$x^2 + \\frac{\\sqrt{3}}{2}$" and "$\\text{H}_2\\text{SO}_4$").
3. Inside JSON strings, escape backslashes properly (e.g., "\\\\frac{a}{b}", "\\\\theta", "\\\\sqrt{x}", "\\\\begin{bmatrix} 1 & 2 \\\\\\\\ 3 & 4 \\\\end{bmatrix}").
4. For Indian currency in Commerce, Accountancy, Economics, and Maths word problems, ALWAYS use the Indian Rupee symbol ₹ (e.g., "₹50,000", "₹1,250") as plain text outside $...$ math delimiters—never replace ₹ with $ and never place raw ₹ inside math mode (use "\\\\text{₹}" only when an equation strictly contains currency).
5. Tailor terminology, question difficulty, and marking style strictly to the requested Board/State, Class/Year, Stream, and Medium.`;

const PRIMARY_MODEL_TIMEOUT_MS = 6000;
const FALLBACK_MODEL_TIMEOUT_MS = 12000;

const FALLBACK_MODELS = Array.from(
  new Set([GEMINI_MODEL, 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'])
);

function getErrorInfo(err: unknown): { status?: number; message: string } {
  if (err && typeof err === 'object') {
    const obj = err as { status?: unknown; code?: unknown; message?: unknown };
    const status = typeof obj.status === 'number' ? obj.status : typeof obj.code === 'number' ? obj.code : undefined;
    const message = typeof obj.message === 'string' ? obj.message : String(err);
    return { status, message };
  }
  return { message: String(err) };
}

function isBusyTimeoutOrNotFound(err: unknown): boolean {
  const { status, message } = getErrorInfo(err);
  if (status === 503 || status === 429 || status === 404) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('timeout') ||
    lower.includes('503') ||
    lower.includes('429') ||
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('is not found') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit')
  );
}

function isBusyOrRateError(err: unknown): boolean {
  const { status, message } = getErrorInfo(err);
  if (status === 503 || status === 429) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('429') ||
    lower.includes('timeout') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit')
  );
}

type GeminiInput = string | Array<Record<string, unknown>>;

async function invokeGeminiWithModel<T>(
  model: string,
  input: GeminiInput,
  systemInstruction: string,
  schema: Record<string, unknown>,
  timeoutMs: number
): Promise<T> {
  if (!ai) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }

  const isLite = model.includes('lite');
  const requestPromise = ai.interactions.create({
    model,
    input: input as Parameters<typeof ai.interactions.create>[0]['input'],
    system_instruction: `${systemInstruction}\n${LATEX_SYSTEM_RULE}`,
    ...(isLite ? {} : { generation_config: { thinking_level: 'low' } }),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  // Prevent unhandled rejection if the promise rejects after timeout wins
  requestPromise.catch(() => {});

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`MODEL_TIMEOUT_${timeoutMs}MS`)), timeoutMs);
  });

  try {
    const interaction = await Promise.race([requestPromise, timeoutPromise]);
    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('Empty response from Gemini API');
    }
    return JSON.parse(raw) as T;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callGeminiJson<T>(
  input: GeminiInput,
  systemInstruction: string,
  schema: Record<string, unknown>,
  primaryTimeoutMs = PRIMARY_MODEL_TIMEOUT_MS
): Promise<T> {
  if (!ai) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }

  let lastError: unknown = null;

  for (let mIdx = 0; mIdx < FALLBACK_MODELS.length; mIdx++) {
    const model = FALLBACK_MODELS[mIdx];
    const timeoutMs = mIdx === 0 ? primaryTimeoutMs : FALLBACK_MODEL_TIMEOUT_MS;
    try {
      return await invokeGeminiWithModel<T>(model, input, systemInstruction, schema, timeoutMs);
    } catch (err) {
      lastError = err;
      // Immediately switch to next backup model on timeout, 404, 503, or 429 without long retries
      if (isBusyTimeoutOrNotFound(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('AI service temporarily unavailable');
}

function handleAiError(res: Response, err: unknown) {
  const { status, message } = getErrorInfo(err);
  if (message === 'GEMINI_NOT_CONFIGURED') {
    return res.status(503).json({
      error: 'Gemini API key is not configured yet. Cached sets remain available, or configure GEMINI_API_KEY in Secrets.',
      retryable: false,
    });
  }
  if (isBusyOrRateError(err)) {
    const code = status === 429 ? 429 : 503;
    return res.status(code).json({
      error: 'AI servers are experiencing high demand right now. Please try again in a moment.',
      retryable: true,
    });
  }
  return res.status(500).json({ error: message, retryable: false });
}

// --- Health & Quota Routes ---
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(ai),
    supabaseConfigured: Boolean(supabaseAdmin),
    model: GEMINI_MODEL,
  });
});

app.get('/api/quota', async (req: Request, res: Response) => {
  const rateKey = getClientRateKey(req);
  const quota = await getRemainingQuota(rateKey);
  res.json(quota);
});

// --- Tool 1: Complete & Unabridged Textbook Syllabus Fetch / Generate ---
app.post('/api/ai/syllabus', async (req: Request, res: Response) => {
  try {
    const {
      board = 'CBSE',
      classYear = '12th',
      stream = 'Science PCM',
      medium = 'English',
      subject = '',
      forceRefresh = false,
      consumeQuota = true,
    } = req.body || {};
    if (!subject || typeof subject !== 'string' || subject.trim().length < 2) {
      return res.status(400).json({ error: 'Please enter a valid subject name.' });
    }

    const cleanSubject = subject.trim();
    const cacheKey = makeCacheKey([board, classYear, stream, medium, cleanSubject, 'full_v2']);
    const rateKey = getClientRateKey(req);

    if (!forceRefresh) {
      const cached = await readSharedCache<Array<{ title: string; weightageHint: string; estimatedHours: number }>>(
        'syllabus_cache',
        cacheKey,
        'chapters'
      );
      if (cached && cached.data.length > 0) {
        const quota = await getRemainingQuota(rateKey);
        return res.json({ chapters: cached.data, cached: true, source: cached.source, quota });
      }
    }

    const preQuota = await getRemainingQuota(rateKey);
    if (consumeQuota !== false && preQuota.remaining <= 0) {
      return res.status(429).json({
        error: `Daily limit of ${DAILY_AI_LIMIT} fresh AI generations reached on this browser/IP. Cached boards & subjects remain unlimited!`,
        dailyLimitReached: true,
        quota: preQuota,
      });
    }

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

    const prompt = `Provide the COMPLETE, UNABRIDGED official textbook Table of Contents / chapter list from Chapter 1 all the way to the VERY FINAL chapter for:
Board/University: ${board}
Class/Year: ${classYear}
Stream: ${stream}
Medium: ${medium}
Subject: ${cleanSubject}

CRITICAL SYLLABUS COMPLETENESS RULES:
1. List EVERY SINGLE CHAPTER from Chapter 1 to the final chapter of the official ${board} textbook (such as NCERT Part 1 + Part 2 combined, Maharashtra State Board Balbharati / eBalbharati textbook, ICSE/ISC, or state board official book).
2. NEVER summarize, skip, merge, or cut off at 5 chapters—include ALL chapters (typically 10 to 26+ chapters depending on the official book, including Part 1 & Part 2 or Prose + Poetry + Grammar/Writing sections if a language textbook).
3. Keep each chapter title exact and authentic in sequential textbook order without numbering prefixes like "1." (the UI numbers them automatically).
4. Include realistic board exam weightageHint (e.g. "High Weightage · ~8 Marks") and estimatedHours (1.5 to 6).`;

    const result = await callGeminiJson<{ chapters: Array<{ title: string; weightageHint: string; estimatedHours: number }> }>(
      prompt,
      'You are an authoritative Indian NCERT, Maharashtra Balbharati, ICSE, State Board, and University textbook index specialist who always returns 100% complete, unabridged chapter lists.',
      schema,
      10000
    );

    const cleanedChapters = (result.chapters || [])
      .map((ch) => ({
        title: String(ch.title || '').replace(/^\d+[.)]\s*/, '').trim(),
        weightageHint: ch.weightageHint || 'Board Weightage',
        estimatedHours: Number(ch.estimatedHours) || 3,
      }))
      .filter((ch) => ch.title.length > 0);

    const quota =
      consumeQuota === false
        ? await getRemainingQuota(rateKey)
        : await (async () => {
            const q = await consumeAiQuota(rateKey);
            return { remaining: q.remaining, used: q.used, limit: DAILY_AI_LIMIT };
          })();

    await writeSharedCache('syllabus_cache', {
      cache_key: cacheKey,
      board,
      class_year: classYear,
      stream,
      medium,
      subject: cleanSubject,
      chapters: cleanedChapters,
    });

    return res.json({
      chapters: cleanedChapters,
      cached: false,
      source: 'gemini',
      quota,
    });
  } catch (err) {
    return handleAiError(res, err);
  }
});

// --- Tool 8: Chat with NightOwl Study Buddy ---
app.post('/api/ai/chat', async (req: Request, res: Response) => {
  try {
    const {
      userMessage = '',
      history = [],
      board = 'CBSE',
      classYear = '12th',
      stream = 'Science PCM',
      medium = 'English',
      studentName = '',
      uiLanguage = 'en',
      activeSubjects = [],
    } = req.body || {};

    const cleanMessage = typeof userMessage === 'string' ? userMessage.trim() : '';
    if (!cleanMessage) {
      return res.status(400).json({ error: 'Please type a question for NightOwl.' });
    }

    const callName = (typeof studentName === 'string' ? studentName.trim() : '') || 'Bro / Dost';

    const schema = {
      type: 'object',
      properties: {
        reply: { type: 'string' },
        calculationChecked: { type: 'boolean' },
        followUpSuggestions: { type: 'array', items: { type: 'string' } },
      },
      required: ['reply', 'calculationChecked', 'followUpSuggestions'],
    };

    const recentHistory = Array.isArray(history)
      ? history
          .slice(-12)
          .map((m: { role?: string; content?: string }) =>
            `${m?.role === 'user' ? callName : 'NightOwl'}: ${String(m?.content || '')}`
          )
          .join('\n')
      : '';

    const langRule =
      uiLanguage === 'hinglish'
        ? `Respond in natural, friendly Hinglish (Hindi + English mix like a relatable Indian backbencher topper bestie—e.g. "Sun ${callName}, yeh topic ekdum halwa hai...", "Simple fundaa yeh hai ${callName}...", "Chinta mat kar ${callName}").`
        : `Respond in crisp, witty, relatable English like a supportive backbencher topper bestie ("Hey ${callName}, here is the 2-second trick...", "Look ${callName}...").`;

    const subjectList = Array.isArray(activeSubjects) ? activeSubjects.join(', ') : '';

    const prompt = `Student Profile:
- Student Name / Nickname: ${callName}
- Course: ${classYear} ${stream} (${board}, ${medium} medium)
- Enrolled Subjects: ${subjectList}

${recentHistory ? `Recent Conversation History (last 12 messages—remember everything discussed here):\n${recentHistory}\n` : ''}
Current Student Question from ${callName}:
"""
${cleanMessage.slice(0, 3000)}
"""

INSTRUCTIONS:
1. Address the student naturally by "${callName}" like a close, supportive backbencher friend.
2. Personality: Friendly, witty backbencher topper-buddy who turns scary textbook jargon into super simple everyday analogies, shortcuts, and high-yield exam tips.
3. ${langRule}
4. Math, Physics, Chemistry, Economics & Accountancy accuracy: Wrap ALL formulas, equations, fractions, matrices, and ledger totals cleanly in $...$ or $$...$$ KaTeX, keep ₹ outside math mode (e.g. ₹12,500), and DOUBLE-CHECK every single arithmetic/algebraic calculation step before writing your final answer! Set calculationChecked to true if you verified numbers/formulas/calculations (or general concept accuracy).
5. Provide 2–3 short followUpSuggestions the student might want to tap next.`;

    const result = await callGeminiJson<{
      reply: string;
      calculationChecked: boolean;
      followUpSuggestions: string[];
    }>(
      prompt,
      `You are NightOwl, a witty, empathetic backbencher topper-buddy talking directly to ${callName} with crystal-clear everyday explanations and verified KaTeX math.`,
      schema,
      5000
    );

    const rateKey = getClientRateKey(req);
    const quota = await getRemainingQuota(rateKey);

    return res.json({
      reply: result.reply,
      calculationChecked: Boolean(result.calculationChecked),
      followUpSuggestions: Array.isArray(result.followUpSuggestions)
        ? result.followUpSuggestions.slice(0, 3)
        : [],
      quota,
    });
  } catch (err) {
    return handleAiError(res, err);
  }
});

// --- Tool 2A: Mock Test Generator (Mixed MCQs + Theory) ---
app.post('/api/ai/mock-test', async (req: Request, res: Response) => {
  try {
    const {
      board = 'CBSE',
      classYear = '12th',
      stream = 'Science PCM',
      medium = 'English',
      subject = '',
      chapterScope = 'Full Syllabus',
      batch = 1,
      excludeTopics = [],
    } = req.body || {};

    if (!subject || typeof subject !== 'string' || subject.trim().length < 2) {
      return res.status(400).json({ error: 'Please select or enter a subject.' });
    }

    const cleanSubject = subject.trim();
    const cleanScope = String(chapterScope || 'Full Syllabus').trim();
    const batchNum = Math.max(1, Number(batch) || 1);
    const cacheKey = makeCacheKey([
      board,
      classYear,
      stream,
      medium,
      cleanSubject,
      cleanScope,
      `b${batchNum}`,
    ]);

    const cached = await readSharedCache<unknown[]>('mock_test_cache', cacheKey, 'questions');
    const rateKey = getClientRateKey(req);
    if (cached) {
      const quota = await getRemainingQuota(rateKey);
      return res.json({ questions: cached.data, cached: true, source: cached.source, quota });
    }

    const preQuota = await getRemainingQuota(rateKey);
    if (preQuota.remaining <= 0) {
      return res.status(429).json({
        error: `Daily limit of ${DAILY_AI_LIMIT} fresh AI generations reached. Switch to cached sets or Mistake Vault (unlimited).`,
        dailyLimitReached: true,
        quota: preQuota,
      });
    }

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

    const isFollowup = batchNum > 1;
    const excludeClause =
      Array.isArray(excludeTopics) && excludeTopics.length > 0
        ? `\nAvoid repeating these already-asked questions: ${excludeTopics.slice(0, 10).join(' | ')}`
        : '';

    const prompt = `Create a fast, high-yield board-pattern mock test batch (${isFollowup ? '5 fresh questions' : '6 crisp questions'}) for:
Board/University: ${board} | Class/Year: ${classYear} | Stream: ${stream} | Medium: ${medium} | Subject: ${cleanSubject} | Scope: ${cleanScope}

Generate exactly ${isFollowup ? '5 questions (2 MCQs of 1M + 3 Theory questions of 2M, 3M, 5M)' : '6 crisp questions (3 MCQs of 1M + 3 Theory questions of 2M, 3M, 5M)'}:
- MCQs (type: "mcq", marks: 1): 4 options, valid correctOptionIndex (0-3), concise 1-2 line step-by-step explanation.
- Theory (type: "theory"): 2–4 concise markingPoints and a crisp step-by-step modelAnswer.
Keep answers concise and high-yield. Use unique IDs prefixed with b${batchNum}_. Wrap all math in $...$ or $$...$$ LaTeX, and use ₹ cleanly for Indian currency.${excludeClause}`;

    const result = await callGeminiJson<{ questions: unknown[] }>(
      prompt,
      'You are a senior board paper setter and examiner.',
      schema
    );

    const quotaCheck = await consumeAiQuota(rateKey);

    await writeSharedCache('mock_test_cache', {
      cache_key: cacheKey,
      board,
      class_year: classYear,
      stream,
      medium,
      subject: cleanSubject,
      chapter_scope: `${cleanScope}::b${batchNum}`,
      questions: result.questions,
    });

    return res.json({
      questions: result.questions,
      cached: false,
      source: 'gemini',
      quota: { remaining: quotaCheck.remaining, used: quotaCheck.used, limit: DAILY_AI_LIMIT },
    });
  } catch (err) {
    return handleAiError(res, err);
  }
});

// --- Tool 2B: High-Frequency PYQ Bank ---
app.post('/api/ai/pyqs', async (req: Request, res: Response) => {
  try {
    const {
      board = 'CBSE',
      classYear = '12th',
      stream = 'Science PCM',
      medium = 'English',
      subject = '',
      chapterScope = 'Full Syllabus',
      batch = 1,
      excludeTopics = [],
    } = req.body || {};

    if (!subject || typeof subject !== 'string' || subject.trim().length < 2) {
      return res.status(400).json({ error: 'Please select or enter a subject.' });
    }

    const cleanSubject = subject.trim();
    const cleanScope = String(chapterScope || 'Full Syllabus').trim();
    const batchNum = Math.max(1, Number(batch) || 1);
    const cacheKey = makeCacheKey([
      board,
      classYear,
      stream,
      medium,
      cleanSubject,
      cleanScope,
      `b${batchNum}`,
    ]);

    const cached = await readSharedCache<unknown[]>('pyq_cache', cacheKey, 'pyqs');
    const rateKey = getClientRateKey(req);
    if (cached) {
      const quota = await getRemainingQuota(rateKey);
      return res.json({ pyqs: cached.data, cached: true, source: cached.source, quota });
    }

    const preQuota = await getRemainingQuota(rateKey);
    if (preQuota.remaining <= 0) {
      return res.status(429).json({
        error: `Daily limit of ${DAILY_AI_LIMIT} fresh AI generations reached. Previously cached PYQ banks remain unlimited!`,
        dailyLimitReached: true,
        quota: preQuota,
      });
    }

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
            required: ['id', 'type', 'marks', 'chapter', 'frequencyTag', 'yearsAppeared', 'question', 'modelAnswer', 'examinerTip'],
          },
        },
      },
      required: ['pyqs'],
    };

    const isFollowup = batchNum > 1;
    const excludeClause =
      Array.isArray(excludeTopics) && excludeTopics.length > 0
        ? `\nAvoid repeating these already-listed PYQs: ${excludeTopics.slice(0, 10).join(' | ')}`
        : '';

    const prompt = `Curate ${isFollowup ? '5 fresh high-frequency' : '6 crisp, high-frequency'} Previous Year Questions (PYQs) frequently repeated in:
Board/University: ${board} | Class/Year: ${classYear} | Stream: ${stream} | Medium: ${medium} | Subject: ${cleanSubject} | Scope: ${cleanScope}

Include ${isFollowup ? '2 MCQs (1M) + 3 repeated Theory/Numerical questions (2M, 3M, 5M)' : '3 MCQs (1M) + 3 repeated Theory/Numerical questions (2M, 3M, 5M)'}.
Keep each modelAnswer step-by-step and concise, include frequencyTag, yearsAppeared, and a 1-line examinerTip. Use unique IDs prefixed with pyq_b${batchNum}_. Wrap all math in $...$ or $$...$$ LaTeX, and use ₹ cleanly for Indian currency.${excludeClause}`;

    const result = await callGeminiJson<{ pyqs: unknown[] }>(
      prompt,
      'You are an experienced exam analyst specializing in Indian board & university PYQ trends.',
      schema
    );

    const quotaCheck = await consumeAiQuota(rateKey);

    await writeSharedCache('pyq_cache', {
      cache_key: cacheKey,
      board,
      class_year: classYear,
      stream,
      medium,
      subject: cleanSubject,
      chapter_scope: `${cleanScope}::b${batchNum}`,
      pyqs: result.pyqs,
    });

    return res.json({
      pyqs: result.pyqs,
      cached: false,
      source: 'gemini',
      quota: { remaining: quotaCheck.remaining, used: quotaCheck.used, limit: DAILY_AI_LIMIT },
    });
  } catch (err) {
    return handleAiError(res, err);
  }
});

// --- Tool 2A Theory Answer Evaluator ---
app.post('/api/ai/evaluate-theory', async (req: Request, res: Response) => {
  try {
    const {
      board = 'CBSE',
      classYear = '12th',
      subject = '',
      question = '',
      maxMarks = 3,
      markingPoints = [],
      modelAnswer = '',
      studentAnswer = '',
    } = req.body || {};

    if (!studentAnswer || typeof studentAnswer !== 'string' || studentAnswer.trim().length < 5) {
      return res.status(400).json({ error: 'Please write a short answer before requesting AI evaluation.' });
    }

    const rateKey = getClientRateKey(req);
    const preQuota = await getRemainingQuota(rateKey);
    if (preQuota.remaining <= 0) {
      return res.status(429).json({
        error: `Daily limit of ${DAILY_AI_LIMIT} AI evaluations/generations reached. You can still reveal model answers freely!`,
        dailyLimitReached: true,
        quota: preQuota,
      });
    }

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
      required: ['awardedMarks', 'maxMarks', 'isMastered', 'matchedPoints', 'missedPoints', 'feedback', 'improvedModelAnswer'],
    };

    const prompt = `Evaluate this student's subjective exam answer strictly against ${board} (${classYear}, ${subject}) board marking scheme:
Question (${maxMarks} Marks): ${question}
Expected Marking Points: ${JSON.stringify(markingPoints)}
Reference Model Answer: ${modelAnswer}
Student's Answer: ${studentAnswer.slice(0, 3000)}

Give fair partial step marking out of ${maxMarks}. List exact matchedPoints and missedPoints (formulas, units, keywords, steps). Mark isMastered true only if awardedMarks >= ${Math.max(1, maxMarks * 0.8)}. Use $...$ LaTeX for any math/chemical symbols.`;

    const evaluation = await callGeminiJson<Record<string, unknown>>(
      prompt,
      'You are an encouraging yet precise board exam answer evaluator.',
      schema
    );

    const quotaCheck = await consumeAiQuota(rateKey);

    return res.json({
      evaluation,
      quota: { remaining: quotaCheck.remaining, used: quotaCheck.used, limit: DAILY_AI_LIMIT },
    });
  } catch (err) {
    return handleAiError(res, err);
  }
});

// --- Tool 3: Instant Notes-to-Flashcard & Quiz Maker ---
app.post('/api/ai/notes-to-quiz', async (req: Request, res: Response) => {
  try {
    const { notes = '', difficulty = 'Medium', medium = 'English', title = 'Study Deck' } = req.body || {};
    if (!notes || typeof notes !== 'string' || notes.trim().length < 40) {
      return res.status(400).json({ error: 'Please paste at least 40 characters of study notes.' });
    }

    const words = notes.trim().split(/\s+/);
    const trimmedNotes = words.slice(0, 4000).join(' ');

    const rateKey = getClientRateKey(req);
    const preQuota = await getRemainingQuota(rateKey);
    if (preQuota.remaining <= 0) {
      return res.status(429).json({
        error: `Daily limit of ${DAILY_AI_LIMIT} fresh AI generations reached. Saved local decks and URL-shared decks remain unlimited!`,
        dailyLimitReached: true,
        quota: preQuota,
      });
    }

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

    const prompt = `Convert these student notes into a study deck at ${difficulty} difficulty (${medium} language preference):
Suggested Title: ${title}
Notes:
"""
${trimmedNotes}
"""

Generate:
- 8 high-yield Q&A flashcards (concise front question/concept, clear back answer, optional quick memory hint).
- 6 4-option MCQs testing conceptual understanding from these notes, with correctOptionIndex (0-3) and step-by-step explanation.
Use $...$ / $$...$$ LaTeX for all math, science, and statistical notation.`;

    const deck = await callGeminiJson<Record<string, unknown>>(
      prompt,
      'You are an expert study coach converting raw notes into high-retention active recall cards and MCQs.',
      schema
    );

    const quotaCheck = await consumeAiQuota(rateKey);

    return res.json({
      deck,
      quota: { remaining: quotaCheck.remaining, used: quotaCheck.used, limit: DAILY_AI_LIMIT },
    });
  } catch (err) {
    return handleAiError(res, err);
  }
});

// --- Tool 6A: Camera & PDF Doubt Solver (Pass 1: Read & Step-by-Step Solve) ---
app.post('/api/ai/doubt-solve', async (req: Request, res: Response) => {
  try {
    const {
      board = 'CBSE',
      classYear = '12th',
      stream = 'Science PCM',
      medium = 'English',
      questionText = '',
      extractedPdfText = '',
      imageBase64 = '',
      imageMimeType = 'image/jpeg',
    } = req.body || {};

    const cleanQuestion = typeof questionText === 'string' ? questionText.trim() : '';
    const cleanPdfText = typeof extractedPdfText === 'string' ? extractedPdfText.trim().slice(0, 8000) : '';
    const cleanImage = typeof imageBase64 === 'string' ? imageBase64.trim() : '';

    if (!cleanImage && cleanPdfText.length < 5 && cleanQuestion.length < 4) {
      return res.status(400).json({ error: 'Please upload a photo/PDF or type your question first.' });
    }

    const rateKey = getClientRateKey(req);
    const preQuota = await getRemainingQuota(rateKey);
    if (preQuota.remaining <= 0) {
      return res.status(429).json({
        error: `Daily limit of ${DAILY_AI_LIMIT} fresh AI solves reached. Your previously solved doubts remain saved offline!`,
        dailyLimitReached: true,
        quota: preQuota,
      });
    }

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

    const promptText = `You are helping a ${classYear} ${stream} student (${board}, ${medium} medium) solve a doubt from an uploaded photo/PDF or typed prompt.
${cleanQuestion ? `Student's note/question prompt: ${cleanQuestion}` : ''}
${cleanPdfText ? `Extracted PDF text:\n"""\n${cleanPdfText}\n"""` : ''}

Instructions:
1. Extract and state the exact question clearly in detectedQuestion (if there is a diagram/image, describe given values accurately).
2. State the keyFormula or core rule used (with $...$ LaTeX).
3. Write clear, numbered step-by-step calculations in steps (each step formatted cleanly with $...$ KaTeX math and ₹ outside math mode for currency).
4. State the exact finalAnswer (with units/direction if applicable).`;

    const input: GeminiInput = cleanImage
      ? [
          {
            type: 'image',
            mime_type: typeof imageMimeType === 'string' && imageMimeType ? imageMimeType : 'image/jpeg',
            data: cleanImage,
          },
          { type: 'text', text: promptText },
        ]
      : promptText;

    const solution = await callGeminiJson<{
      detectedQuestion: string;
      subjectHint: string;
      keyFormula: string;
      steps: string[];
      finalAnswer: string;
    }>(
      input,
      'You are a patient, crystal-clear subject tutor solving textbook and exam questions step-by-step with rigorous math accuracy.',
      schema,
      cleanImage ? 10000 : PRIMARY_MODEL_TIMEOUT_MS
    );

    const quotaCheck = await consumeAiQuota(rateKey);

    return res.json({
      solution,
      quota: { remaining: quotaCheck.remaining, used: quotaCheck.used, limit: DAILY_AI_LIMIT },
    });
  } catch (err) {
    return handleAiError(res, err);
  }
});

// --- Tool 6B: Camera & PDF Doubt Solver (Pass 2: Independent Verification Audit) ---
app.post('/api/ai/doubt-verify', async (req: Request, res: Response) => {
  try {
    const {
      board = 'CBSE',
      classYear = '12th',
      stream = 'Science PCM',
      detectedQuestion = '',
      keyFormula = '',
      pass1Steps = [],
      pass1Answer = '',
      questionText = '',
      extractedPdfText = '',
      imageBase64 = '',
      imageMimeType = 'image/jpeg',
    } = req.body || {};

    if (!detectedQuestion && !pass1Answer) {
      return res.status(400).json({ error: 'Missing Pass 1 solution to verify.' });
    }

    const cleanImage = typeof imageBase64 === 'string' ? imageBase64.trim() : '';
    const cleanPdfText = typeof extractedPdfText === 'string' ? extractedPdfText.trim().slice(0, 6000) : '';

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

    const promptText = `PASS 2 INDEPENDENT AUDIT (${board}, ${classYear}, ${stream}):
Re-verify every single arithmetic operation, algebraic sign, substitution, formula, and unit for the problem below.
If an image or PDF text is attached, also verify that no digit, sign, exponent, or MCQ/sub-part requirement was misread.

Detected Question: ${detectedQuestion}
${questionText ? `Student clue: ${questionText}` : ''}
${cleanPdfText ? `PDF text excerpt:\n${cleanPdfText.slice(0, 3500)}` : ''}
Key Formula: ${keyFormula}
Proposed Pass 1 Steps: ${JSON.stringify(pass1Steps)}
Proposed Pass 1 Final Answer: ${pass1Answer}

Rules:
- Recompute the solution independently (or substitute back / sanity-check units and boundary values).
- Provide 3 to 5 concise audit checks in "checks" (e.g., "Given values match image/text", "Formula & sign convention checked", "Arithmetic & simplification verified", "Units / rounding verified").
- If everything is 100% accurate, set verificationStatus to "double-verified" and keep finalSteps/finalAnswer clean.
- If you catch ANY mistake in Pass 1 (even a sign, arithmetic slip, or missing unit), FIX it in finalSteps and finalAnswer, set verificationStatus to "corrected-and-verified", and explain clearly in correctionNote.
- Use "needs-review" only if the uploaded image/text is too blurry or missing information to be certain.`;

    const input: GeminiInput = cleanImage
      ? [
          {
            type: 'image',
            mime_type: typeof imageMimeType === 'string' && imageMimeType ? imageMimeType : 'image/jpeg',
            data: cleanImage,
          },
          { type: 'text', text: promptText },
        ]
      : promptText;

    const verification = await callGeminiJson<Record<string, unknown>>(
      input,
      'You are an ultra-strict mathematics and science exam checker auditing a solution for calculation, sign, and unit errors.',
      schema,
      cleanImage ? 10000 : PRIMARY_MODEL_TIMEOUT_MS
    );

    return res.json({ verification });
  } catch (err) {
    return handleAiError(res, err);
  }
});

// --- Tool 7: Textbook Index / PDF Chapter Verifier ---
app.post('/api/ai/verify-syllabus-index', async (req: Request, res: Response) => {
  try {
    const {
      board = 'CBSE',
      classYear = '12th',
      stream = 'Science PCM',
      medium = 'English',
      subject = '',
      currentChapters = [],
      extractedPdfText = '',
      imageBase64 = '',
      imageMimeType = 'image/jpeg',
      customNotes = '',
    } = req.body || {};

    const cleanSubject = typeof subject === 'string' ? subject.trim() : '';
    const cleanPdfText = typeof extractedPdfText === 'string' ? extractedPdfText.trim().slice(0, 12000) : '';
    const cleanImage = typeof imageBase64 === 'string' ? imageBase64.trim() : '';
    const cleanNotes = typeof customNotes === 'string' ? customNotes.trim() : '';

    if (!cleanSubject || cleanSubject.length < 2) {
      return res.status(400).json({ error: 'Please select a subject to verify.' });
    }
    if (!cleanImage && cleanPdfText.length < 15 && cleanNotes.length < 10) {
      return res.status(400).json({
        error: 'Please upload a textbook PDF or Table of Contents / Index photo (or paste the index text).',
      });
    }

    const rateKey = getClientRateKey(req);
    const preQuota = await getRemainingQuota(rateKey);
    if (preQuota.remaining <= 0) {
      return res.status(429).json({
        error: `Daily limit of ${DAILY_AI_LIMIT} fresh AI checks reached. Cached syllabi remain unlimited!`,
        dailyLimitReached: true,
        quota: preQuota,
      });
    }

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

    const existingTitles = Array.isArray(currentChapters)
      ? currentChapters.map((c: { title?: string } | string) => (typeof c === 'string' ? c : c?.title || '')).filter(Boolean)
      : [];

    const promptText = `Verify and fix the chapter list for:
Board: ${board} | Class/Year: ${classYear} | Stream: ${stream} | Medium: ${medium} | Subject: ${cleanSubject}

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

    const input: GeminiInput = cleanImage
      ? [
          {
            type: 'image',
            mime_type: typeof imageMimeType === 'string' && imageMimeType ? imageMimeType : 'image/jpeg',
            data: cleanImage,
          },
          { type: 'text', text: promptText },
        ]
      : promptText;

    const verification = await callGeminiJson<{
      detectedBookTitle: string;
      matchedCount: number;
      missingFromApp: string[];
      extraInApp: string[];
      summary: string;
      verifiedChapters: Array<{
        title: string;
        weightageHint: string;
        estimatedHours: number;
        verifiedFromTextbook: boolean;
      }>;
    }>(
      input,
      'You are an Indian school board textbook and syllabus verification specialist.',
      schema,
      cleanImage ? 10000 : PRIMARY_MODEL_TIMEOUT_MS
    );

    const quotaCheck = await consumeAiQuota(rateKey);

    if (Array.isArray(verification.verifiedChapters) && verification.verifiedChapters.length > 0) {
      const cacheKey = makeCacheKey([board, classYear, stream, medium, cleanSubject, 'full_v2']);
      await writeSharedCache('syllabus_cache', {
        cache_key: cacheKey,
        board,
        class_year: classYear,
        stream,
        medium,
        subject: cleanSubject,
        chapters: verification.verifiedChapters.map((c) => ({
          title: c.title,
          weightageHint: c.weightageHint,
          estimatedHours: Number(c.estimatedHours) || 3,
        })),
      });
    }

    return res.json({
      verification,
      quota: { remaining: quotaCheck.remaining, used: quotaCheck.used, limit: DAILY_AI_LIMIT },
    });
  } catch (err) {
    return handleAiError(res, err);
  }
});

// --- SEO Routes: sitemap.xml & robots.txt ---
app.get('/robots.txt', (req: Request, res: Response) => {
  const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  res.type('text/plain').send(`User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`);
});

app.get('/sitemap.xml', (req: Request, res: Response) => {
  const baseUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const routes = [
    '/',
    '/exam-planner',
    '/textbooks',
    '/doubt-solver',
    '/mock-tests',
    '/quiz-maker',
    '/pomodoro',
    '/attendance-calculator',
    '/chat',
  ];
  const lastmod = todayKey();
  const urls = routes
    .map(
      (route) => `  <url>
    <loc>${baseUrl}${route}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${route === '/' ? '1.0' : '0.9'}</priority>
  </url>`
    )
    .join('\n');

  res
    .type('application/xml')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
});

// --- Dev / Prod Frontend Mounting ---
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NightOwl server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
