import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

/** Google's public keys for Firebase Auth ID tokens, as a JWK set. */
export const FIREBASE_ID_TOKEN_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'

/** Allowed clock skew (seconds) between this server and Google's. */
const CLOCK_TOLERANCE_SECONDS = 5

/** Firebase user IDs are at most 128 characters. */
const MAX_UID_LENGTH = 128

let googleKeySet: JWTVerifyGetKey | undefined

/** Google's key set, fetched on first use and cached (and refreshed) by `jose`. */
function getGoogleKeySet(): JWTVerifyGetKey {
  return (googleKeySet ??= createRemoteJWKSet(new URL(FIREBASE_ID_TOKEN_JWKS_URL)))
}

/**
 * Server-side: the Firebase project whose ID tokens are accepted. `FIREBASE_PROJECT_ID`
 * wins; the public client config value is the fallback. `null` when neither is set.
 */
export function getFirebaseProjectId(env: Record<string, string | undefined> = process.env): string | null {
  return env.FIREBASE_PROJECT_ID || env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || null
}

export interface VerifyOptions {
  projectId: string
  /** Keys to verify against; defaults to Google's published securetoken keys. */
  keySet?: JWTVerifyGetKey
}

/**
 * Verifies a Firebase Auth ID token as Firebase documents it (RS256 signed by
 * Google, issuer and audience naming the project, `exp`/`iat`/`auth_time` sane,
 * non-empty `sub`) and resolves to the user ID (`sub`). Rejects otherwise.
 */
export async function verifyFirebaseIdToken(
  token: string,
  { projectId, keySet = getGoogleKeySet() }: VerifyOptions,
): Promise<string> {
  const { payload } = await jwtVerify(token, keySet, {
    algorithms: ['RS256'],
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    requiredClaims: ['sub', 'iat', 'exp'],
    clockTolerance: CLOCK_TOLERANCE_SECONDS,
  })

  const latest = Math.floor(Date.now() / 1000) + CLOCK_TOLERANCE_SECONDS
  if (typeof payload.iat !== 'number' || payload.iat > latest) throw new Error('ID token issued in the future.')
  if (payload.auth_time !== undefined && (typeof payload.auth_time !== 'number' || payload.auth_time > latest)) {
    throw new Error('ID token authenticated in the future.')
  }
  const { sub } = payload
  if (typeof sub !== 'string' || sub === '' || sub.length > MAX_UID_LENGTH) throw new Error('ID token has no valid subject.')
  return sub
}
