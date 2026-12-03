import type { SavedCode } from './code-store'

/**
 * What a browser kept in `localStorage` before local mode existed: completed
 * question IDs (`completed-questions-v1`) and saved code (`saved-code-v1`).
 */
export interface BrowserData {
  completed: string[]
  savedCode: Record<string, SavedCode>
}

/**
 * One-time import of a browser's `localStorage` data into server storage.
 *
 * The server keeps a per-user marker, so the first import attempt decides for
 * good: later attempts (from any tab or device) never merge or overwrite.
 */
export interface BrowserImportStore {
  /**
   * Copies `data` in for the user, atomically, if no import was attempted before
   * and the user has no completed questions and no saved code on the server.
   * Either way the attempt is recorded, so this imports at most once per user.
   * Resolves to whether anything was imported.
   */
  importOnce(userId: string, data: BrowserData): Promise<boolean>
}
