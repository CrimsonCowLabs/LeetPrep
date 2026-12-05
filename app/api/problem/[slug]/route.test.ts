import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_PROBLEM_SLUG_LENGTH } from '@/lib/problem-slug'
import { closeServerStorage } from '@/lib/storage'
import { GET } from './route'

const fetchMock = vi.fn()

/**
 * Next's data cache, in memory. Like the real `unstable_cache` (Next 16), it stores only
 * a result the function resolved with, never a thrown error, keyed by key parts and arguments.
 */
const dataCache = vi.hoisted(() => ({
  entries: new Map<string, unknown>(),
  revalidate: [] as unknown[],
}))

vi.mock('next/cache', () => ({
  unstable_cache:
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>, keyParts: string[] = [], options: { revalidate?: unknown } = {}) =>
    async (...args: A): Promise<R> => {
      const key = JSON.stringify([keyParts, args])
      if (dataCache.entries.has(key)) return dataCache.entries.get(key) as R
      const result = await fn(...args)
      dataCache.entries.set(key, result)
      dataCache.revalidate.push(options.revalidate)
      return result
    },
}))

const question = { title: 'Two Sum', titleSlug: 'two-sum', content: '<p>x</p>' }

let dir: string
let dbPath: string

function get(slug: string) {
  return GET(new NextRequest(`http://localhost/api/problem/${encodeURIComponent(slug)}`), {
    params: Promise.resolve({ slug }),
  })
}

beforeEach(() => {
  dataCache.entries.clear()
  dataCache.revalidate.length = 0
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leetprep-problem-'))
  dbPath = path.join(dir, 'leetprep.db')
  vi.stubEnv('LEETPREP_DB_PATH', dbPath)
})

afterEach(() => {
  closeServerStorage()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('GET /api/problem/[slug]', () => {
  it.each(['', 'Two-Sum', '../graphql', 'two sum', 'a'.repeat(MAX_PROBLEM_SLUG_LENGTH + 1), 'two-sum"}'])(
    'rejects malformed slug %j with 400 and no upstream request',
    async slug => {
      const res = await get(slug)
      expect(res.status).toBe(400)
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  it('forwards a valid slug to LeetCode', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: { question } }))

    const res = await get('two-sum')

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.variables).toEqual({ titleSlug: 'two-sum' })
  })

  it('answers 404 when LeetCode does not know the slug', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: { question: null } }))

    const res = await get('no-such-problem')

    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'Problem not found' })
  })

  it.each(['That question does not exist', 'That question does not exist.', '  THAT QUESTION DOES NOT EXIST  '])(
    'answers 404 when LeetCode reports the GraphQL error %j',
    async message => {
      fetchMock.mockResolvedValue(Response.json({ errors: [{ message }], data: { question: null } }))

      const res = await get('no-such-problem')

      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'Problem not found' })
    }
  )

  it.each([
    ['rate limiting', [{ message: 'Too many requests' }]],
    ['an outage', [{ message: 'Internal server error' }]],
    ['a changed query', [{ message: 'Cannot query field "hints" on type "QuestionNode".' }]],
    ['a field that no longer exists', [{ message: 'Field "exampleTestcases" does not exist on type "QuestionNode".' }]],
    ['an error without a message', [{}]],
    ['an empty error list', []],
  ])('answers 502, not 404, for a GraphQL error from %s', async (_, errors) => {
    fetchMock.mockResolvedValue(Response.json({ errors, data: { question: null } }))

    const res = await get('two-sum')

    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'Failed to fetch problem' })
  })

  it('answers 502, not 404, when LeetCode fails without a question', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: { question: null } }, { status: 500 }))

    const res = await get('two-sum')

    expect(res.status).toBe(502)
  })
})

describe('GET /api/problem/[slug] in vercel mode', () => {
  beforeEach(() => {
    vi.stubEnv('LEETPREP_MODE', 'vercel')
  })

  it('fetches a found problem once, then serves it from the cache for 24 hours', async () => {
    fetchMock.mockImplementation(async () => Response.json({ data: { question } }))

    expect(await (await get('two-sum')).json()).toEqual(question)
    const second = await get('two-sum')
    expect(second.status).toBe(200)
    expect(await second.json()).toEqual(question)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(dataCache.revalidate).toEqual([86400])
  })

  it('never opens a SQLite database', async () => {
    fetchMock.mockImplementation(async () => Response.json({ data: { question } }))

    await get('two-sum')

    expect(fs.existsSync(dbPath)).toBe(false)
  })

  it('asks LeetCode itself rather than through the fetch data cache', async () => {
    fetchMock.mockImplementation(async () => Response.json({ data: { question } }))

    await get('two-sum')

    // A `next.revalidate` fetch would be cached by Next on any HTTP 200, errors included.
    const init = fetchMock.mock.calls[0][1]
    expect(init.cache).toBe('no-store')
    expect(init.next).toBeUndefined()
  })

  it('caches each slug separately', async () => {
    const other = { title: 'Valid Anagram', titleSlug: 'valid-anagram', content: '<p>y</p>' }
    fetchMock
      .mockResolvedValueOnce(Response.json({ data: { question } }))
      .mockResolvedValueOnce(Response.json({ data: { question: other } }))

    await get('two-sum')
    expect(await (await get('valid-anagram')).json()).toEqual(other)
    expect(await (await get('two-sum')).json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['an unknown-slug GraphQL error', { errors: [{ message: 'That question does not exist' }] }, 404],
    ['a rate-limit GraphQL error', { errors: [{ message: 'Too many requests' }], data: { question: null } }, 502],
    ['an outage GraphQL error', { errors: [{ message: 'Internal server error' }] }, 502],
    ['question: null', { data: { question: null } }, 404],
  ])('does not cache %s (sent with HTTP 200)', async (_, body, status) => {
    fetchMock.mockResolvedValueOnce(Response.json(body))
    const first = await get('two-sum')
    expect(first.status).toBe(status)

    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }))
    const second = await get('two-sum')
    expect(second.status).toBe(200)
    expect(await second.json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not cache an upstream failure', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect((await get('two-sum')).status).toBe(502)

    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }))
    expect(await (await get('two-sum')).json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('serves, but does not cache, a problem in a non-OK upstream response', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }, { status: 500 }))
    const first = await get('two-sum')
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual(question)

    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }))
    await get('two-sum')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('GET /api/problem/[slug] in local mode', () => {
  beforeEach(() => {
    vi.stubEnv('LEETPREP_MODE', 'local')
  })

  it('fetches a slug upstream once, then serves it from the cache', async () => {
    fetchMock.mockImplementation(async () => Response.json({ data: { question } }))

    const first = await get('two-sum')
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual(question)

    const second = await get('two-sum')
    expect(second.status).toBe(200)
    expect(await second.json()).toEqual(question)

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('serves a cached problem offline after the server restarts', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }))
    await get('two-sum')
    closeServerStorage()

    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    const res = await get('two-sum')

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('caches each slug separately', async () => {
    const other = { title: 'Valid Anagram', titleSlug: 'valid-anagram', content: '<p>y</p>' }
    fetchMock
      .mockResolvedValueOnce(Response.json({ data: { question } }))
      .mockResolvedValueOnce(Response.json({ data: { question: other } }))

    await get('two-sum')
    expect(await (await get('valid-anagram')).json()).toEqual(other)
    expect(await (await get('two-sum')).json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('caches only in SQLite, not in Next\'s data cache', async () => {
    fetchMock.mockImplementation(async () => Response.json({ data: { question } }))

    await get('two-sum')

    const init = fetchMock.mock.calls[0][1]
    expect(init.cache).toBe('no-store')
    expect(init.next).toBeUndefined()
    expect(dataCache.entries.size).toBe(0)
  })

  it('does not cache a GraphQL error', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ errors: [{ message: 'That question does not exist' }] }))
    const res = await get('two-sum')
    expect(res.status).toBe(404)

    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }))
    expect(await (await get('two-sum')).json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not cache a GraphQL error that is an upstream failure', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ errors: [{ message: 'Too many requests' }] }))
    expect((await get('two-sum')).status).toBe(502)

    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }))
    expect(await (await get('two-sum')).json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not cache a problem LeetCode reports as missing', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: { question: null } }))
    expect((await get('two-sum')).status).toBe(404)

    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }))
    expect(await (await get('two-sum')).json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not cache an upstream failure', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect((await get('two-sum')).status).toBe(502)

    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }))
    expect(await (await get('two-sum')).json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not cache a non-OK upstream response', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }, { status: 500 }))
    await get('two-sum')

    fetchMock.mockResolvedValueOnce(Response.json({ data: { question } }))
    await get('two-sum')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('falls back to LeetCode when the cache database cannot be opened', async () => {
    vi.stubEnv('LEETPREP_DB_PATH', dir) // a directory, so SQLite can't open it
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockImplementation(async () => Response.json({ data: { question } }))

    const res = await get('two-sum')

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falls back to LeetCode when a cached entry cannot be read', async () => {
    fetchMock.mockImplementation(async () => Response.json({ data: { question } }))
    await get('two-sum')
    const { getProblemCache } = await import('@/lib/storage')
    vi.spyOn(getProblemCache()!, 'get').mockRejectedValueOnce(new Error('corrupt row'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await get('two-sum')

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('never opens the cache for a malformed slug', async () => {
    const res = await get('../graphql')
    expect(res.status).toBe(400)
    expect(fs.existsSync(dbPath)).toBe(false)
  })
})
