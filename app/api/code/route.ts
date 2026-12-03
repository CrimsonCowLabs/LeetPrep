import { NextResponse } from 'next/server'
import { authenticateRequest } from '@/lib/auth/request-user'
import { getCodeStore, MAX_CODE_LENGTH, StorageNotConfiguredError, type CodeStore, type SavedCode } from '@/lib/storage'

// Reads mode, DB path and auth per request, and uses the native SQLite module (local mode).
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store' }

const errorResponse = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE })

/**
 * The store and user this request acts on, or the error response to send.
 * Local mode: the single implicit user, in SQLite. Vercel mode: the user whose
 * Firebase ID token the request carries (never one named in the body), in Supabase.
 */
async function resolveCode(request: Request): Promise<{ store: CodeStore; userId: string } | Response> {
  const user = await authenticateRequest(request)
  if ('error' in user) return errorResponse(user.status, user.error)
  try {
    return { store: getCodeStore(), userId: user.userId }
  } catch (error) {
    if (!(error instanceof StorageNotConfiguredError)) throw error
    console.error(error.message)
    return errorResponse(503, 'Code storage is not configured on the server.')
  }
}

const savedCodeResponse = (savedCode: Record<string, SavedCode>) =>
  NextResponse.json({ savedCode }, { headers: NO_STORE })

/**
 * `{ savedCode: { [questionId]: { language, code } } }`: every question's saved code,
 * or only the one named by the `questionId` query parameter (empty if it has none).
 */
export async function GET(request: Request) {
  const target = await resolveCode(request)
  if (target instanceof Response) return target

  const questionId = new URL(request.url).searchParams.get('questionId')
  if (questionId === null) return savedCodeResponse(await target.store.getAllSavedCode(target.userId))

  const saved = await target.store.getSavedCode(target.userId, questionId)
  return savedCodeResponse(saved ? { [questionId]: saved } : {})
}

/** Body `{ questionId: string, language: string, code: string }` saves one question's code; responds with that entry. */
export async function PUT(request: Request) {
  const target = await resolveCode(request)
  if (target instanceof Response) return target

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
