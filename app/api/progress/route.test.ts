import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeServerStorage } from '@/lib/storage'
import { setUpVercelMode } from '@/test/vercel-mode'
import { DELETE, GET, PUT } from './route'

vi.mock('@/lib/auth/firebase-token', async (importOriginal) =>
  (await import('@/test/vercel-mode')).withTestKeySet(await importOriginal()),
)
vi.mock('@/lib/storage/supabase', async (importOriginal) =>
  (await import('@/test/vercel-mode')).withFakeSupabase(await importOriginal()),
)

const PROGRESS_URL = 'http://localhost/api/progress'

let dir: string
let dbPath: string

function put(body: unknown, headers: Record<string, string> = {}) {
  return PUT(
    new Request(PROGRESS_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

const get = (headers: Record<string, string> = {}) => GET(new Request(PROGRESS_URL, { headers }))
const del = (headers: Record<string, string> = {}) => DELETE(new Request(PROGRESS_URL, { method: 'DELETE', headers }))

async function completed(headers: Record<string, string> = {}) {
  const res = await get(headers)
  expect(res.status).toBe(200)
  return ((await res.json()).completed as string[]).sort()
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leetprep-progress-'))
  dbPath = path.join(dir, 'leetprep.db')
  vi.stubEnv('LEETPREP_MODE', 'local')
  vi.stubEnv('LEETPREP_DB_PATH', dbPath)
})

afterEach(() => {
  closeServerStorage()
  vi.unstubAllEnvs()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('/api/progress in local mode', () => {
  it('returns no completed questions for a fresh database', async () => {
    expect(await completed()).toEqual([])
  })

  it('round-trips toggling a question completed and back', async () => {
    let res = await put({ questionId: 'two-sum', completed: true })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ completed: ['two-sum'] })
    await put({ questionId: 'lru-cache', completed: true })
    expect(await completed()).toEqual(['lru-cache', 'two-sum'])

    res = await put({ questionId: 'two-sum', completed: false })
    expect(await res.json()).toEqual({ completed: ['lru-cache'] })
    expect(await completed()).toEqual(['lru-cache'])
  })

  it('resets progress with DELETE', async () => {
    await put({ questionId: 'two-sum', completed: true })
    const res = await del()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ completed: [] })
    expect(await completed()).toEqual([])
  })

  it('stores the database at LEETPREP_DB_PATH and keeps data across a server restart', async () => {
    await put({ questionId: 'two-sum', completed: true })
    expect(fs.existsSync(dbPath)).toBe(true)

    closeServerStorage() // simulate the process going away
    expect(await completed()).toEqual(['two-sum'])
  })

  it('is never cached', async () => {
    const res = await get()
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it.each([
    ['a non-JSON body', 'not json'],
    ['a missing questionId', { completed: true }],
    ['an empty questionId', { questionId: '', completed: true }],
    ['a non-boolean completed', { questionId: 'two-sum', completed: 'yes' }],
  ])('rejects %s with 400', async (_name, body) => {
    const res = await put(body)
    expect(res.status).toBe(400)
    expect(await completed()).toEqual([])
  })
})

describe('/api/progress in vercel mode', () => {
  let vercel: Awaited<ReturnType<typeof setUpVercelMode>>

  beforeEach(async () => {
    vercel = await setUpVercelMode()
  })

  it('serves the signed-in user from Supabase and never touches the SQLite database', async () => {
    const alice = await vercel.authFor('alice')
    const res = await put({ questionId: 'two-sum', completed: true }, alice)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ completed: ['two-sum'] })
    expect(await completed(alice)).toEqual(['two-sum'])
    expect(vercel.rows.get('alice')?.completed_questions).toEqual(['two-sum'])

    expect((await del(alice)).status).toBe(200)
    expect(await completed(alice)).toEqual([])
    expect(fs.existsSync(dbPath)).toBe(false)
  })

  it('rejects requests without a token with 401', async () => {
    expect((await get()).status).toBe(401)
    expect((await put({ questionId: 'two-sum', completed: true })).status).toBe(401)
    expect((await del()).status).toBe(401)
    expect(vercel.rows.size).toBe(0)
  })

  it.each([
    ['a malformed header', 'Token abc'],
    ['a non-JWT bearer token', 'Bearer not-a-jwt'],
  ])('rejects %s with 401', async (_name, authorization) => {
    expect((await get({ Authorization: authorization })).status).toBe(401)
  })

  it('rejects an expired token with 401', async () => {
    const now = Math.floor(Date.now() / 1000)
    const expired = { Authorization: `Bearer ${await vercel.sign('alice', { iat: now - 7200, exp: now - 3600 })}` }
    expect((await get(expired)).status).toBe(401)
    expect((await put({ questionId: 'two-sum', completed: true }, expired)).status).toBe(401)
    expect(vercel.rows.size).toBe(0)
  })

  it('rejects a token signed by someone other than Google with 401', async () => {
    const forger = await (await import('@/test/firebase-tokens')).createTestTokenIssuer()
    const forged = { Authorization: `Bearer ${await forger.sign('alice')}` }
    expect((await put({ questionId: 'two-sum', completed: true }, forged)).status).toBe(401)
    expect(vercel.rows.size).toBe(0)
  })

  it("takes the user from the token: a user id in the body cannot read or write another user's progress", async () => {
    vercel.rows.set('alice', { completed_questions: ['alice-secret'], saved_code: {} })
    const mallory = await vercel.authFor('mallory')

    const res = await put({ questionId: 'two-sum', completed: true, userId: 'alice', user_id: 'alice' }, mallory)
    expect(await res.json()).toEqual({ completed: ['two-sum'] })
    expect(await completed(mallory)).toEqual(['two-sum'])

    await del(mallory)
    expect(vercel.rows.get('alice')?.completed_questions).toEqual(['alice-secret'])
    expect(await completed(await vercel.authFor('alice'))).toEqual(['alice-secret'])
  })

  it('answers 503 when Supabase is not configured', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '')
    expect((await get(await vercel.authFor('alice'))).status).toBe(503)
  })

  it('answers 500 when no Firebase project is configured', async () => {
    const alice = await vercel.authFor('alice')
    vi.stubEnv('FIREBASE_PROJECT_ID', '')
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', '')
    expect((await get(alice)).status).toBe(500)
  })
})
