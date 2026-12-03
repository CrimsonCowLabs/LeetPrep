import { NextResponse } from 'next/server'
import { getLeetPrepMode } from '@/lib/mode'
import { getBrowserImportStore, LOCAL_USER_ID, MAX_CODE_LENGTH, type BrowserData } from '@/lib/storage'

// Reads mode and DB path per request, and uses the native SQLite module.
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store' }

const errorResponse = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE })

const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value !== ''

function parseBrowserData(body: unknown): BrowserData | null {
  const { completed, savedCode } = (body ?? {}) as { completed?: unknown; savedCode?: unknown }
  if (!Array.isArray(completed) || !completed.every(isNonEmptyString)) return null
  if (typeof savedCode !== 'object' || savedCode === null || Array.isArray(savedCode)) return null

  for (const [questionId, entry] of Object.entries(savedCode)) {
    const { language, code } = (entry ?? {}) as { language?: unknown; code?: unknown }
    if (!isNonEmptyString(questionId) || !isNonEmptyString(language)) return null
    if (typeof code !== 'string' || code.length > MAX_CODE_LENGTH) return null
  }
  return { completed, savedCode: savedCode as BrowserData['savedCode'] }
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
  if (getLeetPrepMode() !== 'local') return errorResponse(404, 'The import API is only available in local mode.')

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

  const imported = await getBrowserImportStore().importOnce(LOCAL_USER_ID, data)
  return NextResponse.json({ imported }, { headers: NO_STORE })
}
