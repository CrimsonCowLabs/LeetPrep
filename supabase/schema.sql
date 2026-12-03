-- LeetPrep schema for a fresh Supabase project (vercel mode). Run it in the SQL editor.
-- Existing projects created from the old schema: run supabase/migrations/20261203000000_server_side_access.sql instead.
--
-- Access model: the browser never talks to Supabase. The Next.js server verifies the
-- caller's Firebase ID token, derives the user ID from it and uses the service-role
-- key (SUPABASE_SERVICE_ROLE_KEY, server-only). So `anon` and `authenticated` get no
-- access at all, and RLS stays enabled with no policies as a second line of defence
-- (service_role bypasses RLS).

-- Tables and sequences this role creates in `public` later are not handed to the anon key.
-- (This only covers objects created by the role running the script; every object below
-- also gets explicit grants, which is what actually locks it down.)
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

-- One row per Firebase user.
create table if not exists public.user_progress (
  id uuid default gen_random_uuid() primary key,
  user_id text not null unique,
  completed_questions text[] not null default '{}',
  saved_code jsonb not null default '{}'::jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.user_progress enable row level security;

revoke all on table public.user_progress from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.user_progress to service_role;

-- Marks one question completed or not, atomically (no lost updates between concurrent toggles).
create or replace function public.leetprep_set_completed(p_user_id text, p_question_id text, p_completed boolean)
returns void
language sql
set search_path = ''
as $$
  insert into public.user_progress as up (user_id, completed_questions, updated_at)
  values (p_user_id, case when p_completed then array[p_question_id] else '{}'::text[] end, now())
  on conflict (user_id) do update set
    completed_questions = case
      when not p_completed then array_remove(coalesce(up.completed_questions, '{}'), p_question_id)
      when p_question_id = any(coalesce(up.completed_questions, '{}')) then up.completed_questions
      else array_append(coalesce(up.completed_questions, '{}'), p_question_id)
    end,
    updated_at = now();
$$;

-- Saves one question's code, atomically, leaving the user's other questions untouched.
create or replace function public.leetprep_save_code(p_user_id text, p_question_id text, p_language text, p_code text)
returns void
language sql
set search_path = ''
as $$
  insert into public.user_progress as up (user_id, saved_code, updated_at)
  values (
    p_user_id,
    jsonb_build_object(p_question_id, jsonb_build_object('language', p_language, 'code', p_code)),
    now()
  )
  on conflict (user_id) do update set
    saved_code = coalesce(up.saved_code, '{}'::jsonb) || excluded.saved_code,
    updated_at = now();
$$;

revoke all on function public.leetprep_set_completed(text, text, boolean) from public, anon, authenticated;
revoke all on function public.leetprep_save_code(text, text, text, text) from public, anon, authenticated;
grant execute on function public.leetprep_set_completed(text, text, boolean) to service_role;
grant execute on function public.leetprep_save_code(text, text, text, text) to service_role;
