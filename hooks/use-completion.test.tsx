// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('canvas-confetti', () => ({ default: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))
vi.mock('@/components/auth-provider', () => ({ useAuth: () => ({ user: null }) }))

import { ModeProvider } from '@/components/mode-provider'
import { CompletionProvider, useCompletion } from './use-completion'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const STORAGE_KEY = 'completed-questions-v1'

let ctx: ReturnType<typeof useCompletion>

function Probe() {
  ctx = useCompletion()
  return null
}

let container: HTMLDivElement
let root: Root

/** A fake server: `/api/config` answers `mode`, `/api/progress` behaves like the real route. */
function stubServer(mode: 'local' | 'vercel', initial: string[] = []) {
  const server = new Set(initial)
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/config') return new Response(JSON.stringify({ mode }))
    // The one-time localStorage import is covered in lib/browser-import.test.tsx; here it always declines.
    if (url === '/api/import') return new Response(JSON.stringify({ imported: false }))
    if (url === '/api/progress') {
      const method = init?.method ?? 'GET'
      if (method === 'PUT') {
        const { questionId, completed } = JSON.parse(String(init?.body))
        if (completed) server.add(questionId)
        else server.delete(questionId)
      } else if (method === 'DELETE') {
        server.clear()
      }
      return new Response(JSON.stringify({ completed: [...server] }))
    }
    throw new Error(`unexpected fetch ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, server }
}

async function renderApp() {
  await act(async () => {
    root.render(
      <ModeProvider>
        <CompletionProvider>
          <Probe />
        </CompletionProvider>
      </ModeProvider>,
    )
  })
}

beforeEach(() => {
  localStorage.clear()
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('CompletionProvider in local mode', () => {
  it('loads completed questions from /api/progress, not localStorage', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['from-browser']))
    stubServer('local', ['two-sum'])
    await renderApp()

    expect(ctx.isLoaded).toBe(true)
    expect(ctx.isCompleted('two-sum')).toBe(true)
    expect(ctx.isCompleted('from-browser')).toBe(false)
    expect(ctx.syncStatus).toBe('synced')
  })

  it('persists toggles through /api/progress without writing localStorage', async () => {
    const { fetchMock, server } = stubServer('local')
    await renderApp()

    await act(async () => ctx.toggleCompletion('two-sum'))
    expect(ctx.isCompleted('two-sum')).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('/api/progress', expect.objectContaining({ method: 'PUT' }))
    expect([...server]).toEqual(['two-sum'])

    await act(async () => ctx.toggleCompletion('two-sum'))
    expect(ctx.isCompleted('two-sum')).toBe(false)
    expect([...server]).toEqual([])

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('resets progress through /api/progress', async () => {
    const { fetchMock, server } = stubServer('local', ['two-sum'])
    await renderApp()

    await act(async () => ctx.resetProgress())
    expect(ctx.isCompleted('two-sum')).toBe(false)
    expect(fetchMock).toHaveBeenCalledWith('/api/progress', expect.objectContaining({ method: 'DELETE' }))
    expect(server.size).toBe(0)
  })

  it('reverts a toggle and reports offline when the server rejects it', async () => {
    const { fetchMock } = stubServer('local')
    await renderApp()
    fetchMock.mockImplementationOnce(async () => new Response('boom', { status: 500 }))

    await act(async () => ctx.toggleCompletion('two-sum'))
    expect(ctx.isCompleted('two-sum')).toBe(false)
    expect(ctx.syncStatus).toBe('offline')
  })

  it('restores progress and reports offline when the server rejects a reset', async () => {
    const { fetchMock } = stubServer('local', ['two-sum'])
    await renderApp()
    fetchMock.mockImplementationOnce(async () => new Response('boom', { status: 500 }))

    await act(async () => ctx.resetProgress())
    expect(ctx.isCompleted('two-sum')).toBe(true)
    expect(ctx.syncStatus).toBe('offline')
  })

  it('handles two toggles of the same question before a re-render', async () => {
    const { server } = stubServer('local')
    await renderApp()

    await act(async () => {
      ctx.toggleCompletion('two-sum')
      ctx.toggleCompletion('two-sum')
    })
    expect(ctx.isCompleted('two-sum')).toBe(false)
    expect([...server]).toEqual([])
  })
})

describe('CompletionProvider in vercel mode', () => {
  it('keeps using localStorage and never calls /api/progress', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['from-browser']))
    const { fetchMock } = stubServer('vercel')
    await renderApp()

    expect(ctx.isLoaded).toBe(true)
    expect(ctx.isCompleted('from-browser')).toBe(true)
    expect(ctx.syncStatus).toBe('local')

    await act(async () => ctx.toggleCompletion('two-sum'))
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(['from-browser', 'two-sum'])

    await act(async () => ctx.resetProgress())
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()

    expect(fetchMock).not.toHaveBeenCalledWith('/api/progress', expect.anything())
  })
})
