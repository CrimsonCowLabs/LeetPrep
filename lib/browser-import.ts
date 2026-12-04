// Deep imports: `@/lib/storage` itself pulls in the server-only SQLite module.
import { isQuestionId, toSavedCode, type BrowserData } from '@/lib/storage/browser-import-store'
import type { SavedCode } from '@/lib/storage/code-store'

// The keys the app used before local mode; local mode leaves them untouched.
const PROGRESS_KEY = 'completed-questions-v1'
const CODE_KEY = 'saved-code-v1'
/** Set once the server has answered this browser's import, so later loads don't resend it. */
const IMPORT_DONE_KEY = 'browser-import-done-v1'

const IMPORT_ATTEMPTS = 3
const IMPORT_TIMEOUT_MS = 10_000
const IMPORT_RETRY_DELAY_MS = 250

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
  const completed = Array.isArray(storedCompleted) ? [...new Set(storedCompleted.filter(isQuestionId))] : []

  const savedCode: Record<string, SavedCode> = {}
  const skipped: string[] = []
  const storedCode = readJson(CODE_KEY)
  if (storedCode && typeof storedCode === 'object' && !Array.isArray(storedCode)) {
    for (const [questionId, entry] of Object.entries(storedCode)) {
      const saved = toSavedCode(entry)
      if (isQuestionId(questionId) && saved) savedCode[questionId] = saved
      else skipped.push(questionId)
    }
  }
  if (skipped.length > 0) console.warn('Not importing malformed or oversized saved code for:', skipped)

  if (completed.length === 0 && Object.keys(savedCode).length === 0) return null
  return { completed, savedCode }
}

/**
 * Vercel mode, on sign-out: removes this browser's progress and code, which by then hold
 * the signed-in account's, so the next person to use this browser (or sign in) never sees them.
 */
export function clearAccountDataFromBrowser(): void {
  localStorage.removeItem(PROGRESS_KEY)
  localStorage.removeItem(CODE_KEY)
}

async function postImport(data: BrowserData): Promise<void> {
  const res = await fetch('/api/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    cache: 'no-store',
    signal: AbortSignal.timeout(IMPORT_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`/api/import responded ${res.status}`)
}

/**
 * Local mode: offers this browser's `localStorage` progress and code to the server
 * once. The server (`/api/import`) decides atomically, importing only if it has no
 * data and has never been offered an import, so this is safe from any tab or browser.
 *
 * Must finish before anything loads from or saves to the server, or the template
 * code an opened question saves could make the server look non-empty. A failed
 * request is retried a few times; after that the app carries on without the import
 * (and the next load offers it again, which the server accepts only while it is
 * still empty). Never throws.
 */
export async function importBrowserDataOnce(): Promise<void> {
  try {
    if (localStorage.getItem(IMPORT_DONE_KEY)) return
    const data = readBrowserData()
    if (!data) return

    for (let attempt = 1; ; attempt++) {
      try {
        await postImport(data)
        break
      } catch (e) {
        if (attempt >= IMPORT_ATTEMPTS) throw e
        await new Promise((resolve) => setTimeout(resolve, IMPORT_RETRY_DELAY_MS * attempt))
      }
    }
    localStorage.setItem(IMPORT_DONE_KEY, new Date().toISOString())
  } catch (e) {
    console.error('Failed to import browser data to the server', e)
  }
}
