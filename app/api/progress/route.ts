import { NextResponse } from 'next/server'
import { getLeetPrepMode } from '@/lib/mode'
import { getProgressStore, LOCAL_USER_ID, type ProgressStore } from '@/lib/storage'

// Reads mode and DB path per request, and uses the native SQLite module.
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store' }

/**
 * The store and user this request acts on, or `null` when the progress API is
 * not available. Only local mode (single implicit user, SQLite) is served today;
 * vercel mode keeps syncing from the browser.
 */
function resolveProgress(): { store: ProgressStore; userId: string } | null {
  if (getLeetPrepMode() !== 'local') return null
  return { store: getProgressStore(), userId: LOCAL_USER_ID }
}

const errorResponse = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE })

const notAvailable = () => errorResponse(404, 'The progress API is only available in local mode.')

const completedResponse = (completed: string[]) => NextResponse.json({ completed }, { headers: NO_STORE })

/** `{ completed: string[] }`: the question IDs the user has completed. */
export async function GET() {
  const progress = resolveProgress()
  if (!progress) return notAvailable()
  return completedResponse(await progress.store.getCompleted(progress.userId))
}

/** Body `{ questionId: string, completed: boolean }` marks one question; responds like GET. */
export async function PUT(request: Request) {
  const progress = resolveProgress()
  if (!progress) return notAvailable()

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
export async function DELETE() {
  const progress = resolveProgress()
  if (!progress) return notAvailable()
  await progress.store.reset(progress.userId)
  return completedResponse([])
}
