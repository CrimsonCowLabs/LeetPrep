// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useIsMobile } from './use-mobile'
import { useIsMobile as useIsMobileFromUi } from '@/components/ui/use-mobile'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** A fake viewport: `matchMedia` listeners fire when `resize` crosses the query's width. */
function stubViewport(initialWidth: number) {
  const listeners = new Set<() => void>()
  let width = initialWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => width })
  vi.stubGlobal('matchMedia', (query: string) => {
    const maxWidth = Number(/max-width: (\d+)px/.exec(query)![1])
    return {
      get matches() {
        return width <= maxWidth
      },
      addEventListener: (_: 'change', listener: () => void) => listeners.add(listener),
      removeEventListener: (_: 'change', listener: () => void) => listeners.delete(listener),
    }
  })
  return {
    resize(newWidth: number) {
      width = newWidth
      act(() => listeners.forEach((listener) => listener()))
    },
    listenerCount: () => listeners.size,
  }
}

const seen: boolean[] = []

function Probe() {
  const isMobile = useIsMobile()
  seen.push(isMobile)
  return <span>{isMobile ? 'mobile' : 'desktop'}</span>
}

let container: HTMLDivElement
let root: Root | undefined

beforeEach(() => {
  seen.length = 0
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  container.remove()
  vi.unstubAllGlobals()
})

describe('useIsMobile', () => {
  it('is true below the 768px breakpoint and false from it up', () => {
    stubViewport(767)
    root = createRoot(container)
    act(() => root!.render(<Probe />))
    expect(container.textContent).toBe('mobile')

    act(() => root!.unmount())
    stubViewport(768)
    root = createRoot(container)
    act(() => root!.render(<Probe />))
    expect(container.textContent).toBe('desktop')
  })

  it('follows the viewport across the breakpoint', () => {
    const viewport = stubViewport(1024)
    root = createRoot(container)
    act(() => root!.render(<Probe />))
    expect(container.textContent).toBe('desktop')

    viewport.resize(500)
    expect(container.textContent).toBe('mobile')

    viewport.resize(900)
    expect(container.textContent).toBe('desktop')
  })

  it('renders as desktop on the server, then hydrates without a mismatch and updates', () => {
    const html = renderToString(<Probe />)
    expect(html).toContain('desktop')

    stubViewport(500)
    container.innerHTML = html
    const onRecoverableError = vi.fn()
    act(() => {
      root = hydrateRoot(container, <Probe />, { onRecoverableError })
    })
    expect(onRecoverableError).not.toHaveBeenCalled()
    expect(container.textContent).toBe('mobile')
  })

  it('stops listening to the viewport on unmount', () => {
    const viewport = stubViewport(1024)
    root = createRoot(container)
    act(() => root!.render(<Probe />))
    expect(viewport.listenerCount()).toBe(1)

    act(() => root!.unmount())
    root = undefined
    expect(viewport.listenerCount()).toBe(0)
  })

  it('is the same hook as the one shadcn components import from components/ui', () => {
    expect(useIsMobileFromUi).toBe(useIsMobile)
  })
})
