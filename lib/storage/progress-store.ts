/**
 * Server-side storage for a user's completed questions.
 *
 * This is the storage seam: route handlers depend only on this interface, so a
 * second backend (e.g. Supabase in vercel mode) can implement it without the
 * routes changing. Methods are async so remote backends fit the same shape.
 */
export interface ProgressStore {
  /** IDs of the questions the user has completed. */
  getCompleted(userId: string): Promise<string[]>
  /** Marks one question completed (`true`) or not completed (`false`). Idempotent. */
  setCompleted(userId: string, questionId: string, completed: boolean): Promise<void>
  /** Clears all of the user's completed questions. */
  reset(userId: string): Promise<void>
}

/** In local mode there is no login: everything belongs to this single implicit user. */
export const LOCAL_USER_ID = 'local'
