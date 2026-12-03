import { beforeAll, describe, expect, it } from 'vitest'
import { createForeignKey, createTestTokenIssuer, TEST_PROJECT_ID } from '@/test/firebase-tokens'
import { getFirebaseProjectId, verifyFirebaseIdToken } from './firebase-token'

let issuer: Awaited<ReturnType<typeof createTestTokenIssuer>>
const now = () => Math.floor(Date.now() / 1000)

beforeAll(async () => {
  issuer = await createTestTokenIssuer()
})

const verify = (token: string) => verifyFirebaseIdToken(token, { projectId: TEST_PROJECT_ID, keySet: issuer.keySet })

describe('verifyFirebaseIdToken', () => {
  it('returns the user id from a valid token', async () => {
    expect(await verify(await issuer.sign('user-1'))).toBe('user-1')
  })

  it.each([
    ['an expired token', { exp: now() - 10, iat: now() - 3700 }],
    ['a token issued in the future', { iat: now() + 3600 }],
    ['a token authenticated in the future', { auth_time: now() + 3600 }],
    ['a token for another project', { aud: 'someone-else' }],
    ['a token from another issuer', { iss: 'https://securetoken.google.com/someone-else' }],
    ['a token without a subject', { sub: '' }],
    ['a token with an over-long subject', { sub: 'x'.repeat(129) }],
  ])('rejects %s', async (_name, claims) => {
    await expect(verify(await issuer.sign('user-1', claims))).rejects.toThrow()
  })

  it('rejects a token signed with a key Google did not publish', async () => {
    await expect(verify(await issuer.sign('user-1', {}, await createForeignKey()))).rejects.toThrow()
  })

  it('rejects a token whose payload was edited after signing', async () => {
    const [header, , signature] = (await issuer.sign('user-1')).split('.')
    const payload = Buffer.from(
      JSON.stringify({
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        aud: TEST_PROJECT_ID,
        sub: 'user-2',
        iat: now() - 60,
        exp: now() + 3600,
      }),
    ).toString('base64url')
    await expect(verify(`${header}.${payload}.${signature}`)).rejects.toThrow()
  })

  it('rejects an unsigned token', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')
    const payload = Buffer.from(
      JSON.stringify({
        iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
        aud: TEST_PROJECT_ID,
        sub: 'user-1',
        iat: now() - 60,
        exp: now() + 3600,
      }),
    ).toString('base64url')
    await expect(verify(`${header}.${payload}.`)).rejects.toThrow()
  })

  it('rejects garbage', async () => {
    await expect(verify('not-a-jwt')).rejects.toThrow()
  })
})

describe('getFirebaseProjectId', () => {
  it('prefers the server-only FIREBASE_PROJECT_ID', () => {
    expect(getFirebaseProjectId({ FIREBASE_PROJECT_ID: 'server', NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'public' })).toBe(
      'server',
    )
  })

  it('falls back to NEXT_PUBLIC_FIREBASE_PROJECT_ID', () => {
    expect(getFirebaseProjectId({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'public' })).toBe('public')
  })

  it('is null when neither is set', () => {
    expect(getFirebaseProjectId({})).toBeNull()
  })
})
