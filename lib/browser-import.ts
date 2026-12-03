// Deep imports: `@/lib/storage` itself pulls in the server-only SQLite module.
import type { BrowserData } from '@/lib/storage/browser-import-store'
import { MAX_CODE_LENGTH, type SavedCode } from '@/lib/storage/code-store'

// The keys the app used before local mode; local mode leaves them untouched.
const PROGRESS_KEY = 'completed-questions-v1'
const CODE_KEY = 'saved-code-v1'
/** Set once the server has answered this browser's import, so later loads don't resend it. */
const IMPORT_DONE_KEY = 'browser-import-done-v1'

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value !== ''

function readJson(key: string): unknown {
  try {
    const stored = localStorage.getItem(key)
    return stored === null ? null : JSON.parse(stored)
  } catch {
    return null
  }
}

/** This browser's completed questions and saved code, skipping malformed entries; `null` if it has none. */
export function readBrowserData(): BrowserData | null {
  const storedCompleted = readJson(PROGRESS_KEY)
  const completed = Array.isArray(storedCompleted) ? [...new Set(storedCompleted.filter(isNonEmptyString))] : []

  const savedCode: Record<string, SavedCode> = {}
  const storedCode = readJson(CODE_KEY)
  if (storedCode && typeof storedCode === 'object' && !Array.isArray(storedCode)) {
    for (const [questionId, entry] of Object.entries(storedCode)) {
      const { language, code } = (entry ?? {}) as { language?: unknown; code?: unknown }
      if (!isNonEmptyString(questionId) || !isNonEmptyString(language)) continue
      if (typeof code !== 'string' || code.length > MAX_CODE_LENGTH) continue
      savedCode[questionId] = { language, code }
    }
  }

  if (completed.length === 0 && Object.keys(savedCode).length === 0) return null
  return { completed, savedCode }
}

/**
 * Local mode: offers this browser's `localStorage` progress and code to the server
 * once. The server (`/api/import`) decides atomically, importing only if it has no
 * data and has never been offered an import, so this is safe from any tab or browser.
 *
 * Must finish before anything loads from or saves to the server, or the template
 * code an opened question saves could make the server look non-empty. Never throws:
 * on failure the app carries on, and the next load tries again.
 */
export async function importBrowserDataOnce(): Promise<void> {
  try {
    if (localStorage.getItem(IMPORT_DONE_KEY)) return
    const data = readBrowserData()
    if (!data) return

    const res = await fetch('/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`/api/import responded ${res.status}`)
    localStorage.setItem(IMPORT_DONE_KEY, new Date().toISOString())
  } catch (e) {
    console.error('Failed to import browser data to the server', e)
  }
}
