import { errors } from 'jose'
import { getLeetPrepMode } from '@/lib/mode'
import { LOCAL_USER_ID } from '@/lib/storage/progress-store'
import { getFirebaseProjectId, verifyFirebaseIdToken } from './firebase-token'

/** The user a request acts for, or why it can't be served. */
export type RequestUser = { userId: string } | { status: 401 | 500 | 503; error: string }

const BEARER = /^Bearer\s+(\S+)\s*$/i

/**
 * Server-side: who is calling a storage route.
 *
 * - local mode: always the single implicit user (no login).
 * - vercel mode: the `sub` of the Firebase ID token in `Authorization: Bearer <token>`,
 *   verified against Google's keys. Nothing in the request body or query can choose
 *   the user; a missing, invalid or expired token is a 401.
 */
export async function authenticateRequest(request: Request): Promise<RequestUser> {
  if (getLeetPrepMode() === 'local') return { userId: LOCAL_USER_ID }

  const projectId = getFirebaseProjectId()
  if (!projectId) {
    console.error('Cannot verify sign-ins: set FIREBASE_PROJECT_ID (or NEXT_PUBLIC_FIREBASE_PROJECT_ID).')
    return { status: 500, error: 'Sign-in is not configured on the server.' }
  }

  const token = BEARER.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token) return { status: 401, error: 'Sign in required: send Authorization: Bearer <Firebase ID token>.' }

  try {
    return { userId: await verifyFirebaseIdToken(token, { projectId }) }
  } catch (error) {
    if (error instanceof errors.JWKSTimeout) {
      console.error('Timed out fetching Google signing keys', error)
      return { status: 503, error: 'Could not verify the sign-in right now. Try again.' }
    }
    return { status: 401, error: 'Invalid or expired ID token.' }
  }
}
