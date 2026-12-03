import type { User } from 'firebase/auth'

/** The signed-in user, as far as calling the storage API needs it. */
export type ApiUser = Pick<User, 'getIdToken'>

/**
 * Headers proving who is calling `/api/progress` and `/api/code`. In vercel mode the
 * server only accepts a Firebase ID token (`getIdToken` refreshes it when it is close
 * to expiring); in local mode there is no user and nothing to send.
 */
export async function apiAuthHeaders(user: ApiUser | null): Promise<Record<string, string>> {
  return user ? { Authorization: `Bearer ${await user.getIdToken()}` } : {}
}
