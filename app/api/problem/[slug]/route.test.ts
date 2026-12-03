import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_PROBLEM_SLUG_LENGTH } from '@/lib/problem-slug'
import { GET } from './route'

const fetchMock = vi.fn()

function get(slug: string) {
  return GET(new NextRequest(`http://localhost/api/problem/${encodeURIComponent(slug)}`), {
    params: Promise.resolve({ slug }),
  })
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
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
    const question = { title: 'Two Sum', titleSlug: 'two-sum', content: '<p>x</p>' }
    fetchMock.mockResolvedValue(Response.json({ data: { question } }))

    const res = await get('two-sum')

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(question)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.variables).toEqual({ titleSlug: 'two-sum' })
  })
})
