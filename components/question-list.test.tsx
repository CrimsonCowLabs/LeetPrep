// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Question } from '@/lib/data'
import { QuestionList } from './question-list'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Questions completed when the list first renders.
const initiallyCompleted = vi.hoisted(() => new Set<string>())

// Like the real hook, keeps progress in state, so `isCompleted` changes identity on a toggle.
vi.mock('@/hooks/use-completion', async () => {
  const { useCallback, useState } = await import('react')
  return {
    useCompletion: () => {
      const [completed, setCompleted] = useState(() => new Set(initiallyCompleted))
      const isCompleted = useCallback((id: string) => completed.has(id), [completed])
      const toggleCompletion = useCallback((id: string) => {
        setCompleted((prev) => {
          const next = new Set(prev)
          if (!next.delete(id)) next.add(id)
          return next
        })
      }, [])
      return { isCompleted, toggleCompletion, isLoaded: true }
    },
  }
})

// jsdom does no layout, so Virtuoso would measure a zero-height viewport and render no
// rows. Give every element a 40px-high box and a parent, and report resizes at once, so
// Virtuoso sees a window-sized viewport and renders every row.
class ImmediateResizeObserver {
  constructor(private callback: ResizeObserverCallback) {}
  observe(target: Element) {
    this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver)
  }
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ImmediateResizeObserver)
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
    return this.parentElement
  })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    { top: 0, bottom: 40, left: 0, right: 800, width: 800, height: 40, x: 0, y: 0 } as DOMRect
  )
})

afterAll(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function question(id: string, title: string, score: string): Question {
  return {
    id,
    title,
    difficulty: 'easy',
    leetcodeUrl: `https://leetcode.com/problems/${id}/`,
    companies: { acme: { all: score } },
    topics: ['Array'],
  }
}

const questions = [question('two-sum', 'Two Sum', '0.9'), question('3sum', '3Sum', '0.5')]

let container: HTMLDivElement
let root: Root

async function renderList(props: Partial<React.ComponentProps<typeof QuestionList>> = {}) {
  await act(async () => {
    root.render(<QuestionList questions={questions} companyId="acme" timeframe="all" {...props} />)
  })
  // Virtuoso measures the viewport and rows over a few animation frames before it settles.
  for (let frame = 0; frame < 5; frame++) {
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve))
    })
  }
}

const tbody = () => container.querySelector('tbody')
const rowFor = (title: string) =>
  Array.from(container.querySelectorAll('tbody tr')).find((tr) => tr.textContent?.includes(title))

beforeEach(() => {
  initiallyCompleted.clear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('QuestionList', () => {
  it('renders the headers and a row per question, marking completed ones', async () => {
    initiallyCompleted.add('3sum')
    await renderList()

    const headers = Array.from(container.querySelectorAll('thead th')).map((th) => th.textContent)
    expect(headers).toEqual(expect.arrayContaining(['Status', expect.stringContaining('Problem')]))
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(rowFor('3Sum')?.className).toContain('opacity-40')
    expect(rowFor('3Sum')?.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe('true')
    expect(rowFor('Two Sum')?.className).not.toContain('opacity-40')
    // Virtuoso's `context` and `item` props must not leak onto the DOM as attributes.
    expect(container.querySelector('[context], [item]')).toBeNull()
  })

  it('keeps the table body and its rows when re-rendered with new props', async () => {
    await renderList({ maxFrequency: 1 })
    const body = tbody()
    const row = rowFor('Two Sum')
    expect(body).not.toBeNull()
    expect(row).toBeDefined()

    await renderList({ maxFrequency: 2 })
    expect(tbody()).toBe(body)
    expect(rowFor('Two Sum')).toBe(row)

    await renderList({ questions: [...questions, question('lru-cache', 'LRU Cache', '0.7')] })
    expect(tbody()).toBe(body)
    expect(rowFor('Two Sum')).toBe(row)
    expect(rowFor('LRU Cache')).toBeDefined()
  })

  it('updates a row in place when its question is ticked off', async () => {
    await renderList()
    const body = tbody()
    const row = rowFor('Two Sum')!

    await act(async () => {
      row.querySelector<HTMLElement>('[role="checkbox"]')!.click()
    })

    expect(tbody()).toBe(body)
    expect(rowFor('Two Sum')).toBe(row)
    expect(row.className).toContain('animate-pulse')
    expect(row.className).toContain('opacity-40')
    expect(row.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe('true')
  })
})
