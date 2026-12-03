/**
 * Server-side cache of LeetCode problem descriptions, keyed by problem slug.
 *
 * Shared by every user (problems aren't per-user). It holds the raw upstream
 * `question` payload; sanitising its HTML stays on the client. Only local mode
 * has one (SQLite); vercel mode fetches from LeetCode each time.
 */
export interface ProblemCache {
  /** The cached problem for the slug, or `null` if it was never stored. */
  get(slug: string): Promise<unknown | null>
  /** Stores (replacing any previous entry) the problem for the slug. */
  set(slug: string, question: unknown): Promise<void>
}
