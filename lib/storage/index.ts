import path from 'node:path'
import {
  openSqliteDatabase,
  SqliteBrowserImportStore,
  SqliteCodeStore,
  SqliteProgressStore,
  type SqliteDatabase,
} from './sqlite'
import type { BrowserImportStore } from './browser-import-store'
import type { CodeStore } from './code-store'
import type { ProgressStore } from './progress-store'

export { LOCAL_USER_ID, type ProgressStore } from './progress-store'
export { MAX_CODE_LENGTH, type CodeStore, type SavedCode } from './code-store'
export type { BrowserData, BrowserImportStore } from './browser-import-store'

/** Where the SQLite database lives unless `LEETPREP_DB_PATH` says otherwise. */
export const DEFAULT_DB_PATH = path.join('data', 'leetprep.db')

/** Server-side: the SQLite database path for this process (relative paths resolve from the working directory). */
export function getDbPath(env: Record<string, string | undefined> = process.env): string {
  return path.resolve(env.LEETPREP_DB_PATH || DEFAULT_DB_PATH)
}

interface ServerStorage {
  dbPath: string
  db: SqliteDatabase
  progress: ProgressStore
  code: CodeStore
  browserImport: BrowserImportStore
}

// Kept on globalThis so dev-mode hot reloads reuse one connection instead of leaking them.
const globalForStorage = globalThis as typeof globalThis & { __leetprepStorage?: ServerStorage }

function getServerStorage(): ServerStorage {
  const dbPath = getDbPath()
  const current = globalForStorage.__leetprepStorage
  if (current?.dbPath === dbPath) return current

  current?.db.close()
  const db = openSqliteDatabase(dbPath)
  const storage = {
    dbPath,
    db,
    progress: new SqliteProgressStore(db),
    code: new SqliteCodeStore(db),
    browserImport: new SqliteBrowserImportStore(db),
  }
  globalForStorage.__leetprepStorage = storage
  return storage
}

/**
 * Opens the local-mode database (running migrations) if it isn't open yet.
 * Called on server startup so a bad path or failed migration stops the server early.
 */
export function initServerStorage(): string {
  return getServerStorage().dbPath
}

/** The progress store for local mode, backed by SQLite at `LEETPREP_DB_PATH`. */
export function getProgressStore(): ProgressStore {
  return getServerStorage().progress
}

/** The saved-code store for local mode, backed by the same SQLite database. */
export function getCodeStore(): CodeStore {
  return getServerStorage().code
}

/** The one-time `localStorage` import for local mode, writing to the same SQLite database. */
export function getBrowserImportStore(): BrowserImportStore {
  return getServerStorage().browserImport
}

/** Closes the database connection; the next access reopens it. */
export function closeServerStorage() {
  globalForStorage.__leetprepStorage?.db.close()
  globalForStorage.__leetprepStorage = undefined
}
