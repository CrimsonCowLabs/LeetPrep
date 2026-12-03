import { vi } from 'vitest'
import { createFakeSupabase } from './fake-supabase'
import { createTestTokenIssuer, TEST_PROJECT_ID } from './firebase-tokens'

/**
 * Route tests in vercel mode, without the network: tokens are signed with a local
 * key and verified against it, and Supabase is an in-memory fake.
 *
 * Test files using this must also mock the two seams (hoisted, so they live there):
 *
 *   vi.mock('@/lib/auth/firebase-token', async (importOriginal) =>
 *     (await import('@/test/vercel-mode')).withTestKeySet(await importOriginal()))
 *   vi.mock('@/lib/storage/supabase', async (importOriginal) =>
 *     (await import('@/test/vercel-mode')).withFakeSupabase(await importOriginal()))
 */
const state: {
  issuer?: Awaited<ReturnType<typeof createTestTokenIssuer>>
  supabase?: ReturnType<typeof createFakeSupabase>
} = {}

type FirebaseTokenModule = typeof import('@/lib/auth/firebase-token')
type SupabaseModule = typeof import('@/lib/storage/supabase')

/** `firebase-token` verifying against the test key instead of Google's. */
export function withTestKeySet(original: FirebaseTokenModule): FirebaseTokenModule {
  return {
    ...original,
    verifyFirebaseIdToken: (token, options) => {
      if (!state.issuer) throw new Error('call setUpVercelMode() first')
      return original.verifyFirebaseIdToken(token, { ...options, keySet: state.issuer.keySet })
    },
  }
}

/** `supabase` handing out the fake client instead of a real one. */
export function withFakeSupabase(original: SupabaseModule): SupabaseModule {
  return {
    ...original,
    createSupabaseServiceClient: () => {
      if (!state.supabase) throw new Error('call setUpVercelMode() first')
      return state.supabase.client
    },
  }
}

/** Switches to vercel mode with a fresh key and an empty fake Supabase; call in `beforeEach`. */
export async function setUpVercelMode() {
  vi.stubEnv('LEETPREP_MODE', 'vercel')
  vi.stubEnv('FIREBASE_PROJECT_ID', TEST_PROJECT_ID)
  vi.stubEnv('SUPABASE_URL', 'https://fake.supabase.co')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fake-service-role-key')
  state.issuer = await createTestTokenIssuer()
  state.supabase = createFakeSupabase()
  const issuer = state.issuer
  return {
    rows: state.supabase.rows,
    sign: issuer.sign,
    /** `Authorization` header for a valid ID token of `uid`. */
    authFor: async (uid: string) => ({ Authorization: `Bearer ${await issuer.sign(uid)}` }),
  }
}
