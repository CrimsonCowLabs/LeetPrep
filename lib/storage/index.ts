import path from 'node:path'
import { getLeetPrepMode } from '@/lib/mode'
import {
  openSqliteDatabase,
  SqliteBrowserImportStore,
  SqliteCodeStore,
  SqliteProblemCache,
  SqliteProgressStore,
  type SqliteDatabase,
} from './sqlite'
import type { BrowserImportStore } from './browser-import-store'
import type { CodeStore } from './code-store'
import type { ProblemCache } from './problem-cache'
import type { ProgressStore } from './progress-store'
import { createSupabaseServiceClient, getSupabaseConfig, SupabaseCodeStore, SupabaseProgressStore } from './supabase'

export { LOCAL_USER_ID, type ProgressStore } from './progress-store'
export { MAX_CODE_LENGTH, type CodeStore, type SavedCode } from './code-store'
export type { BrowserData, BrowserImportStore } from './browser-import-store'
export type { ProblemCache } from './problem-cache'

/** Where the SQLite database lives unless `LEETPREP_DB_PATH` says otherwise. */
export const DEFAULT_DB_PATH = path.join('data', 'leetprep.db')

/** Server-side: the SQLite database path for this process (relative paths resolve from the working directory). */
export function getDbPath(env: Record<string, string | undefined> = process.env): string {
  // turbopackIgnore: a runtime data path, not a source file; without it, output file
  // tracing copies the whole project into the standalone build.
  return path.resolve(/* turbopackIgnore: true */ env.LEETPREP_DB_PATH || DEFAULT_DB_PATH)
}

interface ServerStorage {
  dbPath: string
  db: SqliteDatabase
  progress: ProgressStore
  code: CodeStore
  browserImport: BrowserImportStore
  problemCache: ProblemCache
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
    problemCache: new SqliteProblemCache(db),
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

/** Thrown when vercel mode has no Supabase URL or service-role key to store data with. */
export class StorageNotConfiguredError extends Error {
  constructor() {
    super('Supabase is not configured: set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.')
    this.name = 'StorageNotConfiguredError'
  }
}

interface CloudStorage {
  configKey: string
  progress: ProgressStore
  code: CodeStore
}

const globalForCloud = globalThis as typeof globalThis & { __leetprepCloudStorage?: CloudStorage }

/** Vercel mode: Supabase-backed stores, reached with the server-only service-role key. */
function getCloudStorage(): CloudStorage {
  const config = getSupabaseConfig()
  if (!config) throw new StorageNotConfiguredError()
  const configKey = `${config.url}\n${config.serviceRoleKey}`
  const current = globalForCloud.__leetprepCloudStorage
  if (current?.configKey === configKey) return current

  const client = createSupabaseServiceClient(config)
  const storage = { configKey, progress: new SupabaseProgressStore(client), code: new SupabaseCodeStore(client) }
  globalForCloud.__leetprepCloudStorage = storage
  return storage
}

/**
 * The progress store for this process's mode: SQLite at `LEETPREP_DB_PATH` in local
 * mode, Supabase in vercel mode (throws `StorageNotConfiguredError` if it isn't set up).
 */
export function getProgressStore(): ProgressStore {
  return getLeetPrepMode() === 'local' ? getServerStorage().progress : getCloudStorage().progress
}

/** The saved-code store for this process's mode, backed like `getProgressStore()`. */
export function getCodeStore(): CodeStore {
  return getLeetPrepMode() === 'local' ? getServerStorage().code : getCloudStorage().code
}

/** The one-time `localStorage` import for local mode, writing to the same SQLite database. */
export function getBrowserImportStore(): BrowserImportStore {
  return getServerStorage().browserImport
}

/**
 * The shared LeetCode problem cache: SQLite in local mode; `null` in vercel mode,
 * which has no writable disk to keep one on and fetches from LeetCode each time.
 */
export function getProblemCache(): ProblemCache | null {
  return getLeetPrepMode() === 'local' ? getServerStorage().problemCache : null
}

/** Closes the database connection and drops the Supabase client; the next access reopens them. */
export function closeServerStorage() {
  globalForStorage.__leetprepStorage?.db.close()
  globalForStorage.__leetprepStorage = undefined
  globalForCloud.__leetprepCloudStorage = undefined
}
