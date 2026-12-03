import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeServerStorage, MAX_CODE_LENGTH } from '@/lib/storage'
import { GET as getCode, PUT as putCode } from '../code/route'
import { GET as getProgress } from '../progress/route'
import { POST } from './route'

let dir: string

function post(body: unknown) {
  return POST(
    new Request('http://localhost/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

async function serverData() {
  const completed = (await (await getProgress(new Request('http://localhost/api/progress'))).json()).completed
  const savedCode = (await (await getCode(new Request('http://localhost/api/code'))).json()).savedCode
  return { completed, savedCode }
}

const browserData = {
  completed: ['Two Sum', 'LRU Cache'],
  savedCode: { 'Two Sum': { language: 'python', code: 'print(1)' } },
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leetprep-import-'))
  vi.stubEnv('LEETPREP_MODE', 'local')
  vi.stubEnv('LEETPREP_DB_PATH', path.join(dir, 'leetprep.db'))
})

afterEach(() => {
  closeServerStorage()
  vi.unstubAllEnvs()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('/api/import in local mode', () => {
  it('imports browser data into an empty server', async () => {
    const res = await post(browserData)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ imported: true })

    const { completed, savedCode } = await serverData()
    expect([...completed].sort()).toEqual(['LRU Cache', 'Two Sum'])
    expect(savedCode).toEqual(browserData.savedCode)
  })

  it('imports nothing when the server already has data', async () => {
    await putCode(
      new Request('http://localhost/api/code', {
        method: 'PUT',
        body: JSON.stringify({ questionId: 'Two Sum', language: 'go', code: 'package main' }),
      }),
    )
    const res = await post(browserData)
    expect(await res.json()).toEqual({ imported: false })
    expect(await serverData()).toEqual({
      completed: [],
      savedCode: { 'Two Sum': { language: 'go', code: 'package main' } },
    })
  })

  it('imports at most once', async () => {
    await post({ completed: ['Two Sum'], savedCode: {} })
    const res = await post(browserData)
    expect(await res.json()).toEqual({ imported: false })
    expect(await serverData()).toEqual({ completed: ['Two Sum'], savedCode: {} })
  })

  it.each([
    ['non-JSON', 'not json'],
    ['missing fields', {}],
    ['a non-string question ID', { completed: [1], savedCode: {} }],
    ['an empty question ID', { completed: [''], savedCode: {} }],
    ['an empty language', { completed: [], savedCode: { a: { language: '', code: '' } } }],
    ['non-string code', { completed: [], savedCode: { a: { language: 'go', code: 1 } } }],
    ['code over the limit', { completed: [], savedCode: { a: { language: 'go', code: 'x'.repeat(MAX_CODE_LENGTH + 1) } } }],
  ])('rejects %s without recording an import', async (_, body) => {
    const res = await post(body)
    expect(res.status).toBe(400)

    expect(await (await post(browserData)).json()).toEqual({ imported: true })
  })
})

describe('/api/import in vercel mode', () => {
  it('is not available', async () => {
    vi.stubEnv('LEETPREP_MODE', 'vercel')
    const res = await post(browserData)
    expect(res.status).toBe(404)
  })
})
