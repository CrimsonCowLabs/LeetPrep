import { NextResponse } from 'next/server'
import { authenticateRequest } from '@/lib/auth/request-user'
import { getProgressStore, StorageNotConfiguredError, type ProgressStore } from '@/lib/storage'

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
async function resolveProgress(request: Request): Promise<{ store: ProgressStore; userId: string } | Response> {
  const user = await authenticateRequest(request)
  if ('error' in user) return errorResponse(user.status, user.error)
  try {
    return { store: getProgressStore(), userId: user.userId }
  } catch (error) {
    if (!(error instanceof StorageNotConfiguredError)) throw error
    console.error(error.message)
    return errorResponse(503, 'Progress storage is not configured on the server.')
  }
}

const completedResponse = (completed: string[]) => NextResponse.json({ completed }, { headers: NO_STORE })

/** `{ completed: string[] }`: the question IDs the user has completed. */
export async function GET(request: Request) {
  const progress = await resolveProgress(request)
  if (progress instanceof Response) return progress
  return completedResponse(await progress.store.getCompleted(progress.userId))
}

/** Body `{ questionId: string, completed: boolean }` marks one question; responds like GET. */
export async function PUT(request: Request) {
  const progress = await resolveProgress(request)
  if (progress instanceof Response) return progress

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse(400, 'Body must be JSON.')
  }
  const { questionId, completed } = (body ?? {}) as { questionId?: unknown; completed?: unknown }
  if (typeof questionId !== 'string' || questionId === '' || typeof completed !== 'boolean') {
    return errorResponse(400, 'Expected { questionId: non-empty string, completed: boolean }.')
  }

  await progress.store.setCompleted(progress.userId, questionId, completed)
  return completedResponse(await progress.store.getCompleted(progress.userId))
}

/** Resets all of the user's progress; responds like GET. */
export async function DELETE(request: Request) {
  const progress = await resolveProgress(request)
  if (progress instanceof Response) return progress
  await progress.store.reset(progress.userId)
  return completedResponse([])
}
