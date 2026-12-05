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

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params

  if (!isValidProblemSlug(slug)) {
    return NextResponse.json({ error: 'Invalid slug' }, { status: 400 })
  }

  // Local mode: a problem fetched once is served from SQLite from then on (works offline).
  const cache = await openProblemCache()
  // A failed read only costs the cache; fall back to fetching from LeetCode.
  const cached = await cache?.get(slug).catch(error => console.error('Failed to read cached problem', slug, error))
  if (cached) return NextResponse.json(cached)

  try {
    const res = await fetch(LEETCODE_GRAPHQL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: QUERY,
        variables: { titleSlug: slug },
      }),
      next: { revalidate: 86400 },
    })

    const data = await res.json()

    if (data.errors) {
      // Only LeetCode's unknown-slug error means the problem doesn't exist; any other
      // GraphQL error (rate limiting, an outage, a changed query) is an upstream failure.
      return isQuestionNotFound(data.errors)
        ? NextResponse.json({ error: 'Problem not found' }, { status: 404 })
        : NextResponse.json({ error: 'Failed to fetch problem' }, { status: 502 })
    }

    const question = data.data?.question || null
    if (!question) {
      // LeetCode answers an unknown slug with `question: null`; anything else without one is an upstream failure.
      return res.ok
        ? NextResponse.json({ error: 'Problem not found' }, { status: 404 })
        : NextResponse.json({ error: 'Failed to fetch problem' }, { status: 502 })
    }
    // Only a successful, found problem is cached; errors and misses are asked again next time.
    if (cache && res.ok && typeof question === 'object') {
      // A failed write only costs the cache; still serve the problem just fetched.
      await cache.set(slug, question).catch(error => console.error('Failed to cache problem', slug, error))
    }
    return NextResponse.json(question)
  } catch {
    return NextResponse.json({ error: 'Failed to fetch problem' }, { status: 502 })
  }
}
