-- Locks an existing LeetPrep Supabase project down to server-only access (issue #7).
-- Run once in the SQL editor of a project created from the old supabase/schema.sql,
-- before (or right as) deploying the app version that talks to Supabase through its
-- own API routes with SUPABASE_SERVICE_ROLE_KEY: that version needs the functions
-- created below, and older deployed browsers stop syncing once this runs.
-- Safe to re-run. Existing rows are kept.
--
-- Before: the browser used the anon key with a client-chosen user_id, and anon had
-- full grants (and the README suggested disabling RLS), so anyone could read or
-- overwrite any user's data. After: only service_role can touch the data.

begin;

-- Stop handing objects this role creates in `public` later to the anon key. (Only covers
-- objects created by the role running this; the explicit grants below are what lock
-- down the existing table and functions.)
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

-- Table: no access for anon/authenticated; least privilege for service_role.
revoke all on table public.user_progress from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.user_progress to service_role;

-- RLS back on (in case it was disabled as the old README said), with no policies:
-- anon/authenticated can see nothing even if a grant ever reappears.
alter table public.user_progress enable row level security;
drop policy if exists "Users can view own progress" on public.user_progress;
drop policy if exists "Users can insert own progress" on public.user_progress;
drop policy if exists "Users can update own progress" on public.user_progress;

-- The old upsert RPC was unused and executable by anyone with the anon key.
drop function if exists public.upsert_user_progress(text, text[], jsonb);

-- Columns the server relies on being present.
update public.user_progress set completed_questions = '{}' where completed_questions is null;
update public.user_progress set saved_code = '{}'::jsonb where saved_code is null;
alter table public.user_progress alter column completed_questions set not null;
alter table public.user_progress alter column saved_code set not null;

-- Per-question updates used by the server (same definitions as supabase/schema.sql).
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

commit;
