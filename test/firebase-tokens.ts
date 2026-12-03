import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose'

export const TEST_PROJECT_ID = 'leetprep-test'

/**
 * A locally generated signing key standing in for Google's securetoken keys, so
 * tests can mint Firebase-shaped ID tokens without touching the network.
 */
export async function createTestTokenIssuer(projectId = TEST_PROJECT_ID) {
  const kid = 'test-key'
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const keySet = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid, alg: 'RS256', use: 'sig' }] })

  /** A valid ID token for `uid`; `claims` overrides or adds claims (e.g. an expired `exp`). */
  async function sign(uid: string, claims: JWTPayload = {}, key: CryptoKey = privateKey) {
    const now = Math.floor(Date.now() / 1000)
    return new SignJWT({
      iss: `https://securetoken.google.com/${projectId}`,
      aud: projectId,
      sub: uid,
      user_id: uid,
      auth_time: now - 60,
      iat: now - 60,
      exp: now + 3600,
      ...claims,
    })
      .setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' })
      .sign(key)
  }

  return { keySet, sign }
}

/** Another private key, for signing tokens the test key set does not trust. */
export async function createForeignKey(): Promise<CryptoKey> {
  return (await generateKeyPair('RS256')).privateKey
}
