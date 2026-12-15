-- NightOwl Supabase Postgres Schema
-- Free-tier optimized: Shared AI Cache (syllabi, mock tests, PYQs) + Optional User Sync

create extension if not exists "pgcrypto";

-- 1. Shared Syllabus Cache (Keyed by Board + Class + Stream + Medium + Subject)
create table if not exists public.syllabus_cache (
  id uuid primary key default gen_random_uuid(),
  cache_key text unique not null,
  board text not null,
  class_year text not null,
  stream text not null,
  medium text not null,
  subject text not null,
  chapters jsonb not null default '[]'::jsonb,
  hit_count integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_syllabus_cache_lookup
  on public.syllabus_cache (board, class_year, stream, medium, subject);

-- 2. Shared Mock Test Cache (Mixed MCQs + Theory Questions)
create table if not exists public.mock_test_cache (
  id uuid primary key default gen_random_uuid(),
  cache_key text unique not null,
  board text not null,
  class_year text not null,
  stream text not null,
  medium text not null,
  subject text not null,
  chapter_scope text not null default 'Full Syllabus',
  questions jsonb not null default '[]'::jsonb,
  hit_count integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_mock_test_cache_lookup
  on public.mock_test_cache (board, class_year, stream, medium, subject, chapter_scope);

-- 3. Shared High-Frequency PYQ Bank Cache
create table if not exists public.pyq_cache (
  id uuid primary key default gen_random_uuid(),
  cache_key text unique not null,
  board text not null,
  class_year text not null,
  stream text not null,
  medium text not null,
  subject text not null,
  chapter_scope text not null default 'Full Syllabus',
  pyqs jsonb not null default '[]'::jsonb,
  hit_count integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_pyq_cache_lookup
  on public.pyq_cache (board, class_year, stream, medium, subject, chapter_scope);

-- 4. Optional Cloud Sync: User Preferences & Student Profile
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  board text not null default 'CBSE',
  class_year text not null default '12th',
  stream text not null default 'Science PCM',
  medium text not null default 'English',
  ui_language text not null default 'en',
  theme text not null default 'navy',
  font_scale text not null default 'default',
  blue_light_filter boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 5. Optional Cloud Sync: User Study State (Plans, Mistake Vault, Flashcards, Pomodoro, Attendance)
create table if not exists public.user_study_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  exam_plans jsonb not null default '[]'::jsonb,
  mistake_vault jsonb not null default '[]'::jsonb,
  flashcard_decks jsonb not null default '[]'::jsonb,
  pomodoro_stats jsonb not null default '{}'::jsonb,
  attendance_subjects jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 6. Daily Free-Tier AI Generation Rate Limiter (Server-Side)
create table if not exists public.ai_rate_limits (
  rate_key text not null,
  usage_date date not null default current_date,
  request_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (rate_key, usage_date)
);

-- Row Level Security (RLS)
alter table public.syllabus_cache enable row level security;
alter table public.mock_test_cache enable row level security;
alter table public.pyq_cache enable row level security;
alter table public.user_profiles enable row level security;
alter table public.user_study_data enable row level security;
alter table public.ai_rate_limits enable row level security;

-- Public read access for shared zero-cost caches (writes handled via server service role)
create policy "Public read syllabus cache"
  on public.syllabus_cache for select
  using (true);

create policy "Public read mock test cache"
  on public.mock_test_cache for select
  using (true);

create policy "Public read pyq cache"
  on public.pyq_cache for select
  using (true);

-- Authenticated user policies for optional cloud sync
create policy "Users manage own profile"
  on public.user_profiles for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own study data"
  on public.user_study_data for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Atomic rate limit increment helper (callable by service role)
create or replace function public.increment_ai_rate_limit(p_rate_key text, p_limit integer default 8)
returns table(allowed boolean, current_count integer, remaining integer)
language plpgsql
security definer
as $$
declare
  v_count integer;
begin
  insert into public.ai_rate_limits (rate_key, usage_date, request_count, updated_at)
  values (p_rate_key, current_date, 1, now())
  on conflict (rate_key, usage_date)
  do update set
    request_count = case
      when public.ai_rate_limits.request_count < p_limit
        then public.ai_rate_limits.request_count + 1
      else public.ai_rate_limits.request_count
    end,
    updated_at = now()
  returning request_count into v_count;

  -- Check if we actually incremented or were already at limit
  if v_count > p_limit then
    return query select false, v_count, 0;
  end if;

  return query select true, v_count, greatest(0, p_limit - v_count);
end;
$$;
