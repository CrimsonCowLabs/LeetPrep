import { unstable_cache } from 'next/cache'
import { NextRequest, NextResponse } from 'next/server'
import { isValidProblemSlug } from '@/lib/problem-slug'
import { getLeetPrepMode } from '@/lib/mode'
import type { ProblemCache } from '@/lib/storage'

// Local mode reads and writes the SQLite problem cache (a native module).
export const runtime = 'nodejs'

const LEETCODE_GRAPHQL = 'https://leetcode.com/graphql'

const QUERY = `
query questionData($titleSlug: String!) {
  question(titleSlug: $titleSlug) {
    title
    titleSlug
    content
    difficulty
    exampleTestcases
    topicTags { name slug }
    hints
  }
}
`

/**
 * Local mode's SQLite problem cache, or `null` in vercel mode or if it can't be opened.
 * Storage is imported only in local mode, so vercel mode never loads the SQLite module.
 */
async function openProblemCache(): Promise<ProblemCache | null> {
  if (getLeetPrepMode() !== 'local') return null
  try {
    const { getProblemCache } = await import('@/lib/storage')
    return getProblemCache()
  } catch (error) {
    console.error('Problem cache unavailable', error)
    return null
  }
}

// LeetCode's GraphQL error for an unknown slug: "That question does not exist".
const QUESTION_NOT_FOUND = /\bquestion does not exist\b/i

/** Whether LeetCode's GraphQL errors say the question doesn't exist (rather than some other failure). */
function isQuestionNotFound(errors: unknown): boolean {
  return (
    Array.isArray(errors) &&
    errors.some(error => typeof error?.message === 'string' && QUESTION_NOT_FOUND.test(error.message))
  )
}

/** What the route answers for a slug fetched from LeetCode, and whether it may be cached. */
type ProblemAnswer = { status: 200 | 404 | 502; body: unknown; cacheable: boolean }

const NOT_FOUND: ProblemAnswer = { status: 404, body: { error: 'Problem not found' }, cacheable: false }
const UPSTREAM_FAILURE: ProblemAnswer = { status: 502, body: { error: 'Failed to fetch problem' }, cacheable: false }

/** Asks LeetCode for a problem, bypassing Next's fetch cache. Throws if LeetCode can't be reached. */
async function fetchProblem(slug: string): Promise<ProblemAnswer> {
  const res = await fetch(LEETCODE_GRAPHQL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: QUERY,
      variables: { titleSlug: slug },
    }),
    // Next's fetch cache keeps any HTTP 200, and LeetCode sends errors and misses with 200.
    cache: 'no-store',
  })

  const data = await res.json()

  if (data.errors) {
    // Only LeetCode's unknown-slug error means the problem doesn't exist; any other
    // GraphQL error (rate limiting, an outage, a changed query) is an upstream failure.
    return isQuestionNotFound(data.errors) ? NOT_FOUND : UPSTREAM_FAILURE
  }

  const question = data.data?.question || null
  if (!question) {
    // LeetCode answers an unknown slug with `question: null`; anything else without one is an upstream failure.
    return res.ok ? NOT_FOUND : UPSTREAM_FAILURE
  }
  // Only a successful, found problem is cached; errors and misses are asked again next time.
  return { status: 200, body: question, cacheable: res.ok && typeof question === 'object' }
}

/** Carries an answer that must not be cached out of `unstable_cache`, which keeps only what resolves. */
class UncacheableAnswer extends Error {
  constructor(readonly answer: ProblemAnswer) {
    super('Uncacheable problem answer')
  }
}

/** Vercel mode: Next's data cache keeps a found problem for 24 hours, and nothing else. */
const fetchCachedProblem = unstable_cache(
  async (slug: string): Promise<ProblemAnswer> => {
    const answer = await fetchProblem(slug)
    if (!answer.cacheable) throw new UncacheableAnswer(answer)
    return answer
  },
  ['leetcode-problem'],
  { revalidate: 86400 }
)

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params

  if (!isValidProblemSlug(slug)) {
    return NextResponse.json({ error: 'Invalid slug' }, { status: 400 })
  }

  try {
    if (getLeetPrepMode() !== 'local') {
      const answer = await fetchCachedProblem(slug).catch(error => {
        if (error instanceof UncacheableAnswer) return error.answer
        throw error
      })
      return NextResponse.json(answer.body, { status: answer.status })
    }

    // Local mode: a problem fetched once is served from SQLite from then on (works offline).
    const cache = await openProblemCache()
    // A failed read only costs the cache; fall back to fetching from LeetCode.
    const cached = await cache?.get(slug).catch(error => console.error('Failed to read cached problem', slug, error))
    if (cached) return NextResponse.json(cached)

    const answer = await fetchProblem(slug)
    if (cache && answer.cacheable) {
      // A failed write only costs the cache; still serve the problem just fetched.
      await cache.set(slug, answer.body).catch(error => console.error('Failed to cache problem', slug, error))
    }
    return NextResponse.json(answer.body, { status: answer.status })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch problem' }, { status: 502 })
  }
}
