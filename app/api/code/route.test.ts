import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeServerStorage, MAX_CODE_LENGTH } from '@/lib/storage'
import { GET, PUT } from './route'

let dir: string
let dbPath: string

function put(body: unknown) {
  return PUT(
    new Request('http://localhost/api/code', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

function get(questionId?: string) {
  const url = new URL('http://localhost/api/code')
  if (questionId !== undefined) url.searchParams.set('questionId', questionId)
  return GET(new Request(url))
}

async function savedCode(questionId?: string) {
  const res = await get(questionId)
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
  beforeEach(() => {
    vi.stubEnv('LEETPREP_MODE', undefined)
  })

  it('is not available and never touches the database', async () => {
    expect((await get()).status).toBe(404)
    expect((await put({ questionId: 'two-sum', language: 'python', code: 'x' })).status).toBe(404)
    expect(fs.existsSync(dbPath)).toBe(false)
  })
})
