import { NextResponse } from 'next/server'
import { getLeetPrepMode } from '@/lib/mode'
import { getCodeStore, LOCAL_USER_ID, MAX_CODE_LENGTH, type CodeStore, type SavedCode } from '@/lib/storage'

// Reads mode and DB path per request, and uses the native SQLite module.
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * The store and user this request acts on, or `null` when the code API is not
 * available. Only local mode (single implicit user, SQLite) is served today;
 * vercel mode keeps saving code from the browser.
 */
function resolveCode(): { store: CodeStore; userId: string } | null {
  if (getLeetPrepMode() !== 'local') return null
  return { store: getCodeStore(), userId: LOCAL_USER_ID }
}

const errorResponse = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE })

const notAvailable = () => errorResponse(404, 'The code API is only available in local mode.')

const savedCodeResponse = (savedCode: Record<string, SavedCode>) =>
  NextResponse.json({ savedCode }, { headers: NO_STORE })

/**
 * `{ savedCode: { [questionId]: { language, code } } }`: every question's saved code,
 * or only the one named by the `questionId` query parameter (empty if it has none).
 */
export async function GET(request: Request) {
  const target = resolveCode()
  if (!target) return notAvailable()

  const questionId = new URL(request.url).searchParams.get('questionId')
  if (questionId === null) return savedCodeResponse(await target.store.getAllSavedCode(target.userId))

  const saved = await target.store.getSavedCode(target.userId, questionId)
  return savedCodeResponse(saved ? { [questionId]: saved } : {})
}

/** Body `{ questionId: string, language: string, code: string }` saves one question's code; responds with that entry. */
export async function PUT(request: Request) {
  const target = resolveCode()
  if (!target) return notAvailable()

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse(400, 'Body must be JSON.')
  }
  const { questionId, language, code } = (body ?? {}) as {
    questionId?: unknown
    language?: unknown
    code?: unknown
  }
  if (
    typeof questionId !== 'string' ||
    questionId === '' ||
    typeof language !== 'string' ||
    language === '' ||
    typeof code !== 'string'
  ) {
    return errorResponse(400, 'Expected { questionId: non-empty string, language: non-empty string, code: string }.')
  }
  if (code.length > MAX_CODE_LENGTH) {
    return errorResponse(413, `Code must be at most ${MAX_CODE_LENGTH} characters.`)
  }

  const saved = { language, code }
  await target.store.saveCode(target.userId, questionId, saved)
  return savedCodeResponse({ [questionId]: saved })
}
