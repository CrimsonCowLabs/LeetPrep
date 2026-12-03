import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeServerStorage } from '@/lib/storage'
import { DELETE, GET, PUT } from './route'

let dir: string
let dbPath: string

function put(body: unknown) {
  return PUT(
    new Request('http://localhost/api/progress', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

async function completed() {
  const res = await GET()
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
    const res = await DELETE()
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
    const res = await GET()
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
  beforeEach(() => {
    vi.stubEnv('LEETPREP_MODE', undefined)
  })

  it('is not available and never touches the database', async () => {
    expect((await GET()).status).toBe(404)
    expect((await put({ questionId: 'two-sum', completed: true })).status).toBe(404)
    expect((await DELETE()).status).toBe(404)
    expect(fs.existsSync(dbPath)).toBe(false)
  })
})
