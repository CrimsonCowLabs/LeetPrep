import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { toSavedCode } from './browser-import-store'
import type { CodeStore, SavedCode } from './code-store'
import type { ProgressStore } from './progress-store'

/*
 * Vercel-mode storage: Supabase, reached only from the server with the service-role
 * key. The browser never talks to Supabase; route handlers verify the caller's
 * Firebase ID token and pass the verified user ID in here. The schema (one
 * `user_progress` row per user, plus the per-question update functions used below)
 * is in `supabase/schema.sql`.
 */

const TABLE = 'user_progress'

export interface SupabaseConfig {
  url: string
  serviceRoleKey: string
}

/**
 * Server-side: the Supabase URL and service-role key, or `null` if either is missing.
 * The key is deliberately not `NEXT_PUBLIC_`, so it never reaches the browser bundle.
 */
export function getSupabaseConfig(env: Record<string, string | undefined> = process.env): SupabaseConfig | null {
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY
  return url && serviceRoleKey ? { url, serviceRoleKey } : null
}

export function createSupabaseServiceClient({ url, serviceRoleKey }: SupabaseConfig): SupabaseClient {
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

function check(error: { message: string } | null, action: string) {
  if (error) throw new Error(`Supabase ${action} failed: ${error.message}`)
}

/** One column of the user's row, or `null` when the user has no row yet. */
async function selectColumn(client: SupabaseClient, userId: string, column: string): Promise<unknown> {
  const { data, error } = await client.from(TABLE).select(column).eq('user_id', userId).maybeSingle()
  check(error, `read of ${column}`)
  return data ? (data as unknown as Record<string, unknown>)[column] : null
}

export class SupabaseProgressStore implements ProgressStore {
  constructor(private readonly client: SupabaseClient) {}

  async getCompleted(userId: string): Promise<string[]> {
    const completed = await selectColumn(this.client, userId, 'completed_questions')
    return Array.isArray(completed) ? completed.filter((id): id is string => typeof id === 'string') : []
  }

  async setCompleted(userId: string, questionId: string, completed: boolean): Promise<void> {
    // One atomic statement in the database, so concurrent toggles of different questions can't lose each other.
    const { error } = await this.client.rpc('leetprep_set_completed', {
      p_user_id: userId,
      p_question_id: questionId,
      p_completed: completed,
    })
    check(error, 'setCompleted')
  }

  async reset(userId: string): Promise<void> {
    const { error } = await this.client
      .from(TABLE)
      .update({ completed_questions: [], updated_at: new Date().toISOString() })
      .eq('user_id', userId)
    check(error, 'reset')
  }
}

export class SupabaseCodeStore implements CodeStore {
  constructor(private readonly client: SupabaseClient) {}

  async getAllSavedCode(userId: string): Promise<Record<string, SavedCode>> {
    const stored = await selectColumn(this.client, userId, 'saved_code')
    const all: Record<string, SavedCode> = {}
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      for (const [questionId, entry] of Object.entries(stored)) {
        const saved = toSavedCode(entry) // rows written by older clients may hold anything
        if (saved) all[questionId] = saved
      }
    }
    return all
  }

  async getSavedCode(userId: string, questionId: string): Promise<SavedCode | null> {
    return (await this.getAllSavedCode(userId))[questionId] ?? null
  }

  async saveCode(userId: string, questionId: string, { language, code }: SavedCode): Promise<void> {
    // Merges this one question into the stored map atomically, leaving the others untouched.
    const { error } = await this.client.rpc('leetprep_save_code', {
      p_user_id: userId,
      p_question_id: questionId,
      p_language: language,
      p_code: code,
    })
    check(error, 'saveCode')
  }
}
