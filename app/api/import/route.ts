import { NextResponse } from 'next/server'
import { getLeetPrepMode } from '@/lib/mode'
import { getBrowserImportStore, LOCAL_USER_ID, MAX_CODE_LENGTH, type BrowserImportStore } from '@/lib/storage'
import { isQuestionId, toSavedCode, type BrowserData } from '@/lib/storage/browser-import-store'

// Reads mode and DB path per request, and uses the native SQLite module.
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * The store and user this request acts on, or `null` when the import API is not
 * available. Only local mode (single implicit user, SQLite) is served; vercel
 * mode syncs through /api/progress and /api/code for signed-in users instead.
 */
function resolveImport(): { store: BrowserImportStore; userId: string } | null {
  if (getLeetPrepMode() !== 'local') return null
  return { store: getBrowserImportStore(), userId: LOCAL_USER_ID }
}

const errorResponse = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE })

const notAvailable = () => errorResponse(404, 'The import API is only available in local mode.')

/** The body as browser data, or `null` if any part of it is malformed (nothing is imported then). */
function parseBrowserData(body: unknown): BrowserData | null {
  const { completed, savedCode } = (body ?? {}) as { completed?: unknown; savedCode?: unknown }
  if (!Array.isArray(completed) || !completed.every(isQuestionId)) return null
  if (typeof savedCode !== 'object' || savedCode === null || Array.isArray(savedCode)) return null

  const parsed: BrowserData['savedCode'] = {}
  for (const [questionId, entry] of Object.entries(savedCode)) {
    const saved = toSavedCode(entry)
    if (!isQuestionId(questionId) || !saved) return null
    parsed[questionId] = saved
  }
  return { completed, savedCode: parsed }
}

/**
 * One-time import of a browser's `localStorage` data into local mode.
 *
 * Body `{ completed: string[], savedCode: { [questionId]: { language, code } } }`.
 * Responds `{ imported: boolean }`: the server copies the data in only if it has
 * no progress and no saved code, and only on the first import attempt ever, so
 * later calls (from any tab or browser) never merge or overwrite.
 */
export async function POST(request: Request) {
  const target = resolveImport()
  if (!target) return notAvailable()

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse(400, 'Body must be JSON.')
  }
  const data = parseBrowserData(body)
  if (!data) {
    return errorResponse(
      400,
      `Expected { completed: non-empty string[], savedCode: { [questionId]: { language: non-empty string, code: string of at most ${MAX_CODE_LENGTH} characters } } }.`,
    )
  }

  const imported = await target.store.importOnce(target.userId, data)
  return NextResponse.json({ imported }, { headers: NO_STORE })
}
