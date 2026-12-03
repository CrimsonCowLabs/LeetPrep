/** Code a user wrote for one question, in the language they wrote it in. */
export interface SavedCode {
  language: string
  code: string
}

/** Longest code (in characters) the code API will store for one question. */
export const MAX_CODE_LENGTH = 200_000

/**
 * Server-side storage for the code a user has written, one entry per question.
 *
 * Like `ProgressStore`, this is the storage seam: route handlers depend only on
 * this interface: SQLite implements it in local mode, Supabase in vercel mode.
 */
export interface CodeStore {
  /** Every question's saved code for the user, keyed by question ID. */
  getAllSavedCode(userId: string): Promise<Record<string, SavedCode>>
  /** The user's saved code for one question, or `null` if there is none. */
  getSavedCode(userId: string, questionId: string): Promise<SavedCode | null>
  /** Saves (replacing any previous entry) the user's code for one question. */
  saveCode(userId: string, questionId: string, saved: SavedCode): Promise<void>
}
