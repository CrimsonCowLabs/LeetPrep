import type { SupabaseClient } from '@supabase/supabase-js'

interface Row {
  completed_questions: string[]
  saved_code: Record<string, unknown>
}

/**
 * An in-memory stand-in for the server's Supabase client, covering only the calls
 * the Supabase stores make. The two RPCs behave like the SQL functions in
 * `supabase/schema.sql`. `rows` is the `user_progress` table, keyed by `user_id`.
 */
export function createFakeSupabase(initial: Record<string, Partial<Row>> = {}) {
  const rows = new Map<string, Row>(
    Object.entries(initial).map(([userId, row]) => [userId, { completed_questions: [], saved_code: {}, ...row }]),
  )
  const ok = { error: null }

  const rowFor = (userId: string): Row => {
    let row = rows.get(userId)
    if (!row) rows.set(userId, (row = { completed_questions: [], saved_code: {} }))
    return row
  }

  const expectUserIdFilter = (column: string) => {
    if (column !== 'user_id') throw new Error(`fake Supabase only filters on user_id, got ${column}`)
  }

  const client = {
    from(table: string) {
      if (table !== 'user_progress') throw new Error(`unexpected table ${table}`)
      return {
        select: (column: keyof Row) => ({
          eq: (filter: string, userId: string) => ({
            maybeSingle: async () => {
              expectUserIdFilter(filter)
              const row = rows.get(userId)
              return { data: row ? { [column]: row[column] } : null, error: null }
            },
          }),
        }),
        update: (values: Partial<Row>) => ({
          eq: async (filter: string, userId: string) => {
            expectUserIdFilter(filter)
            const row = rows.get(userId)
            if (row) {
              if (values.completed_questions) row.completed_questions = values.completed_questions
              if (values.saved_code) row.saved_code = values.saved_code
            }
            return ok
          },
        }),
      }
    },

    async rpc(fn: string, args: Record<string, unknown>) {
      const row = rowFor(String(args.p_user_id))
      if (fn === 'leetprep_set_completed') {
        const questionId = String(args.p_question_id)
        const others = row.completed_questions.filter((id) => id !== questionId)
        row.completed_questions = args.p_completed ? [...others, questionId] : others
        return ok
      }
      if (fn === 'leetprep_save_code') {
        row.saved_code = {
          ...row.saved_code,
          [String(args.p_question_id)]: { language: args.p_language, code: args.p_code },
        }
        return ok
      }
      throw new Error(`unexpected rpc ${fn}`)
    },
  }

  return { client: client as unknown as SupabaseClient, rows }
}
