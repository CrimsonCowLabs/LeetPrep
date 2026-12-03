import { NextRequest, NextResponse } from 'next/server'
import { isValidProblemSlug } from '@/lib/problem-slug'
import { getProblemCache } from '@/lib/storage'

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

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params

  if (!isValidProblemSlug(slug)) {
    return NextResponse.json({ error: 'Invalid slug' }, { status: 400 })
  }

  // Local mode: a problem fetched once is served from SQLite from then on (works offline).
  const cache = getProblemCache()
  const cached = await cache?.get(slug)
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
      return NextResponse.json({ error: data.errors[0]?.message }, { status: 404 })
    }

    const question = data.data?.question || null
    // Only a successful, found problem is cached; errors and misses are asked again next time.
    if (cache && res.ok && question && typeof question === 'object') {
      // A failed write only costs the cache; still serve the problem just fetched.
      await cache.set(slug, question).catch(error => console.error('Failed to cache problem', slug, error))
    }
    return NextResponse.json(question)
  } catch {
    return NextResponse.json({ error: 'Failed to fetch problem' }, { status: 502 })
  }
}
