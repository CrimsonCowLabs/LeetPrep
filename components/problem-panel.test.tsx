// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProblemPanel } from './problem-panel'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const fetchMock = vi.fn()

let container: HTMLDivElement
let root: Root

async function renderPanel(slug = 'two-sum') {
  await act(async () => {
    root.render(<ProblemPanel leetcodeSlug={slug} difficulty="Easy" />)
  })
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('ProblemPanel', () => {
  it('shows the problem LeetCode returned', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        title: 'Two Sum',
        titleSlug: 'two-sum',
        content: '<p>Find two numbers.</p>',
        difficulty: 'Easy',
        exampleTestcases: '',
        topicTags: [],
        hints: [],
      }),
    )

    await renderPanel()

    expect(fetchMock).toHaveBeenCalledWith('/api/problem/two-sum')
    expect(container.textContent).toContain('Two Sum')
    expect(container.textContent).toContain('Find two numbers.')
  })

  it.each([
    ['the route\'s not-found error', Response.json({ error: 'Problem not found' }, { status: 404 })],
    ['a GraphQL error message', Response.json({ error: 'That question does not exist' }, { status: 404 })],
    ['a body that is not JSON', new Response('Not Found', { status: 404 })],
  ])('says the problem was not found for a 404 with %s', async (_, response) => {
    fetchMock.mockResolvedValue(response)

    await renderPanel('no-such-problem')

    expect(container.textContent).toContain('Problem not found')
    expect(container.textContent).not.toContain('Failed to load problem')
  })

  it('keeps the generic error when the request fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    await renderPanel()

    expect(container.textContent).toContain('Failed to load problem')
    expect(container.textContent).not.toContain('not found')
  })

  it("keeps the route's error when LeetCode fails upstream", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: 'Failed to fetch problem' }, { status: 502 }))

    await renderPanel()

    expect(container.textContent).toContain('Failed to fetch problem')
    expect(container.textContent).not.toContain('not found')
  })
})
