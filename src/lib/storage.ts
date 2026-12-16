const CLIENT_ID_KEY = 'nightowl_client_id';
const LEGACY_CACHE_PREFIX = 'nightowl_study_cache_v1_';
const STUDY_CACHE_PREFIX = 'nightowl_study_cache_v2_';
const FULL_SYLLABUS_MIGRATION_KEY = 'nightowl_full_syllabus_v3_migrated';
const MAX_CACHE_ENTRIES_PER_KIND = 30;

// Purge legacy v1 caches and pre-upgrade partial syllabus cache once on module load
try {
  (['syllabus', 'mock', 'pyq'] as const).forEach((k) => {
    localStorage.removeItem(`${LEGACY_CACHE_PREFIX}${k}`);
  });
  if (!localStorage.getItem(FULL_SYLLABUS_MIGRATION_KEY)) {
    localStorage.removeItem(`${STUDY_CACHE_PREFIX}syllabus`);
    localStorage.setItem(FULL_SYLLABUS_MIGRATION_KEY, '1');
  }
} catch {
  // Ignore storage errors
}

export function getClientId(): string {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id = `owl_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return 'owl_session';
  }
}

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

// --- Offline localStorage Cache for Syllabi, Mock Tests & PYQs ---
export type StudyCacheKind = 'syllabus' | 'mock' | 'pyq';

export function buildStudyCacheKey(parts: string[]): string {
  return parts.map((p) => p.trim().toLowerCase().replace(/\s+/g, '_')).join('__');
}

interface CacheBucket<T> {
  entries: Record<string, { payload: T; savedAt: number }>;
}

function hasMalformedDelimitersInString(str: string): boolean {
  // Strip $$...$$ blocks and escaped \$ then check if an odd number of $ remain
  const stripped = str.replace(/\\\$/g, '').replace(/\$\$[\s\S]*?\$\$/g, '');
  const singleDollars = (stripped.match(/\$/g) || []).length;
  return singleDollars % 2 !== 0;
}

function hasMalformedCachedPayload(payload: unknown): boolean {
  if (!Array.isArray(payload)) return false;
  for (const item of payload) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const textFields = [obj.question, obj.modelAnswer, obj.explanation, obj.examinerTip];
    for (const f of textFields) {
      if (typeof f === 'string' && hasMalformedDelimitersInString(f)) return true;
    }
    if (Array.isArray(obj.options)) {
      for (const opt of obj.options) {
        if (typeof opt === 'string' && hasMalformedDelimitersInString(opt)) return true;
      }
    }
  }
  return false;
}

export function readStudyCache<T>(kind: StudyCacheKind, key: string): T | null {
  try {
    const storageKey = `${STUDY_CACHE_PREFIX}${kind}`;
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const bucket = JSON.parse(raw) as CacheBucket<T>;
    const entry = bucket?.entries?.[key];
    if (!entry) return null;
    if (hasMalformedCachedPayload(entry.payload)) {
      delete bucket.entries[key];
      localStorage.setItem(storageKey, JSON.stringify(bucket));
      return null;
    }
    return entry.payload;
  } catch {
    return null;
  }
}

export function writeStudyCache<T>(kind: StudyCacheKind, key: string, payload: T): void {
  try {
    const storageKey = `${STUDY_CACHE_PREFIX}${kind}`;
    const raw = localStorage.getItem(storageKey);
    const bucket: CacheBucket<T> = raw ? (JSON.parse(raw) as CacheBucket<T>) : { entries: {} };
    if (!bucket.entries) bucket.entries = {};

    bucket.entries[key] = { payload, savedAt: Date.now() };

    const keys = Object.keys(bucket.entries);
    if (keys.length > MAX_CACHE_ENTRIES_PER_KIND) {
      keys
        .sort((a, b) => (bucket.entries[a]?.savedAt || 0) - (bucket.entries[b]?.savedAt || 0))
        .slice(0, keys.length - MAX_CACHE_ENTRIES_PER_KIND)
        .forEach((oldKey) => {
          delete bucket.entries[oldKey];
        });
    }

    localStorage.setItem(storageKey, JSON.stringify(bucket));
  } catch {
    // Ignore storage quota errors
  }
}

export interface ApiPostOptions {
  onStatusChange?: (status: string) => void;
  maxRetries?: number;
}

export async function apiPost<T>(
  endpoint: string,
  body: unknown,
  options?: ApiPostOptions
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 2;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-NightOwl-Client': getClientId(),
      },
      body: JSON.stringify(body),
    });

    const data = (await res.json()) as T & {
      error?: string;
      dailyLimitReached?: boolean;
      retryable?: boolean;
    };

    if (res.ok) {
      return data;
    }

    const isTransient = (res.status === 503 || res.status === 429) && !data.dailyLimitReached;
    if (isTransient && attempt < maxRetries) {
      options?.onStatusChange?.('Generating your paper...');
      await new Promise((resolve) => setTimeout(resolve, 2000));
      continue;
    }

    throw new Error(data.error || `Request failed (${res.status})`);
  }

  throw new Error('AI servers are busy right now. Please try again in a moment.');
}

export async function apiGet<T>(endpoint: string): Promise<T> {
  const res = await fetch(endpoint, {
    headers: {
      'X-NightOwl-Client': getClientId(),
    },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}
