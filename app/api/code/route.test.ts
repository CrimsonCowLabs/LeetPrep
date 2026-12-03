import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeServerStorage, MAX_CODE_LENGTH } from '@/lib/storage'
import { setUpVercelMode } from '@/test/vercel-mode'
import { GET, PUT } from './route'

vi.mock('@/lib/auth/firebase-token', async (importOriginal) =>
  (await import('@/test/vercel-mode')).withTestKeySet(await importOriginal()),
)
vi.mock('@/lib/storage/supabase', async (importOriginal) =>
  (await import('@/test/vercel-mode')).withFakeSupabase(await importOriginal()),
)

let dir: string
let dbPath: string

function put(body: unknown, headers: Record<string, string> = {}) {
  return PUT(
    new Request('http://localhost/api/code', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

function get(questionId?: string, headers: Record<string, string> = {}) {
  const url = new URL('http://localhost/api/code')
  if (questionId !== undefined) url.searchParams.set('questionId', questionId)
  return GET(new Request(url, { headers }))
}

async function savedCode(questionId?: string, headers: Record<string, string> = {}) {
  const res = await get(questionId, headers)
  expect(res.status).toBe(200)
  return (await res.json()).savedCode
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leetprep-code-'))
  dbPath = path.join(dir, 'leetprep.db')
  vi.stubEnv('LEETPREP_MODE', 'local')
  vi.stubEnv('LEETPREP_DB_PATH', dbPath)
})

afterEach(() => {
  closeServerStorage()
  vi.unstubAllEnvs()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('/api/code in local mode', () => {
  it('returns no saved code for a fresh database', async () => {
    expect(await savedCode()).toEqual({})
    expect(await savedCode('two-sum')).toEqual({})
  })

  it('saves code per question with its language and loads it back', async () => {
    const res = await put({ questionId: 'Two Sum', language: 'python', code: 'print(1)' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ savedCode: { 'Two Sum': { language: 'python', code: 'print(1)' } } })
    await put({ questionId: 'LRU Cache', language: 'go', code: 'package main' })

    expect(await savedCode()).toEqual({
      'Two Sum': { language: 'python', code: 'print(1)' },
      'LRU Cache': { language: 'go', code: 'package main' },
    })
    expect(await savedCode('Two Sum')).toEqual({ 'Two Sum': { language: 'python', code: 'print(1)' } })
  })

  it('persists resetting a question back to its template', async () => {
    await put({ questionId: 'two-sum', language: 'python', code: 'my attempt' })
    await put({ questionId: 'two-sum', language: 'javascript', code: '// template' })
    expect(await savedCode('two-sum')).toEqual({ 'two-sum': { language: 'javascript', code: '// template' } })
  })

  it('accepts empty code', async () => {
    expect((await put({ questionId: 'two-sum', language: 'python', code: '' })).status).toBe(200)
    expect(await savedCode('two-sum')).toEqual({ 'two-sum': { language: 'python', code: '' } })
  })

  it('keeps saved code across a server restart', async () => {
    await put({ questionId: 'two-sum', language: 'rust', code: 'fn main() {}' })
    expect(fs.existsSync(dbPath)).toBe(true)

    closeServerStorage() // simulate the process going away
    expect(await savedCode()).toEqual({ 'two-sum': { language: 'rust', code: 'fn main() {}' } })
  })

  it('is never cached', async () => {
    expect((await get()).headers.get('cache-control')).toBe('no-store')
  })

  it.each([
    ['a non-JSON body', 'not json'],
    ['a missing questionId', { language: 'python', code: 'x' }],
    ['an empty questionId', { questionId: '', language: 'python', code: 'x' }],
    ['a missing language', { questionId: 'two-sum', code: 'x' }],
    ['an empty language', { questionId: 'two-sum', language: '', code: 'x' }],
    ['a non-string code', { questionId: 'two-sum', language: 'python', code: 42 }],
  ])('rejects %s with 400', async (_name, body) => {
    const res = await put(body)
    expect(res.status).toBe(400)
    expect(await savedCode()).toEqual({})
  })

  it('rejects code over the size limit with 413', async () => {
    const res = await put({ questionId: 'two-sum', language: 'python', code: 'x'.repeat(MAX_CODE_LENGTH + 1) })
    expect(res.status).toBe(413)
    expect(await savedCode()).toEqual({})
  })
})

describe('/api/code in vercel mode', () => {
  let vercel: Awaited<ReturnType<typeof setUpVercelMode>>

  beforeEach(async () => {
    vercel = await setUpVercelMode()
  })

  it('serves the signed-in user from Supabase and never touches the SQLite database', async () => {
    const alice = await vercel.authFor('alice')
    const res = await put({ questionId: 'two-sum', language: 'python', code: 'print(1)' }, alice)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ savedCode: { 'two-sum': { language: 'python', code: 'print(1)' } } })
    await put({ questionId: 'lru-cache', language: 'go', code: 'package main' }, alice)

    expect(await savedCode(undefined, alice)).toEqual({
      'two-sum': { language: 'python', code: 'print(1)' },
      'lru-cache': { language: 'go', code: 'package main' },
    })
    expect(await savedCode('two-sum', alice)).toEqual({ 'two-sum': { language: 'python', code: 'print(1)' } })
    expect(fs.existsSync(dbPath)).toBe(false)
  })

  it('rejects requests without a valid token with 401', async () => {
    expect((await get()).status).toBe(401)
    expect((await put({ questionId: 'two-sum', language: 'python', code: 'x' })).status).toBe(401)
    expect((await get(undefined, { Authorization: 'Bearer not-a-jwt' })).status).toBe(401)
    expect(vercel.rows.size).toBe(0)
  })

  it('rejects an expired token with 401', async () => {
    const now = Math.floor(Date.now() / 1000)
    const expired = { Authorization: `Bearer ${await vercel.sign('alice', { iat: now - 7200, exp: now - 3600 })}` }
    expect((await get(undefined, expired)).status).toBe(401)
    expect((await put({ questionId: 'two-sum', language: 'python', code: 'x' }, expired)).status).toBe(401)
    expect(vercel.rows.size).toBe(0)
  })

  it("takes the user from the token: a user id in the body or query cannot read or write another user's code", async () => {
    vercel.rows.set('alice', { completed_questions: [], saved_code: { 'two-sum': { language: 'go', code: 'secret' } } })
    const mallory = await vercel.authFor('mallory')

    const res = await put(
      { questionId: 'two-sum', language: 'python', code: 'overwrite', userId: 'alice', user_id: 'alice' },
      mallory,
    )
    expect(res.status).toBe(200)
    const url = new URL('http://localhost/api/code?userId=alice&user_id=alice')
    const read = await GET(new Request(url, { headers: mallory }))
    expect((await read.json()).savedCode).toEqual({ 'two-sum': { language: 'python', code: 'overwrite' } })

    expect(await savedCode(undefined, await vercel.authFor('alice'))).toEqual({
      'two-sum': { language: 'go', code: 'secret' },
    })
  })

  it('answers 503 when Supabase is not configured', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '')
    expect((await get(undefined, await vercel.authFor('alice'))).status).toBe(503)
  })
})
