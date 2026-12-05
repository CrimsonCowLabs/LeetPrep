// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('canvas-confetti', () => ({ default: vi.fn() }))
const auth = vi.hoisted(() => ({ user: null as { uid: string; getIdToken: () => Promise<string> } | null }))
vi.mock('@/components/auth-provider', () => ({ useAuth: () => ({ user: auth.user }) }))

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

const ALICE_TOKEN = 'alice-id-token'

/**
 * A fake server: `/api/config` answers `mode`, `/api/progress` behaves like the real
 * route (in vercel mode, only for requests carrying Alice's ID token).
 */
function stubServer(mode: 'local' | 'vercel', initial: string[] = []) {
  const server = new Set(initial)
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization
    if (url === '/api/progress' && mode === 'vercel' && authorization !== `Bearer ${ALICE_TOKEN}`) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 })
    }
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
  auth.user = null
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

  it('reports syncing while progress is loading from /api/progress', async () => {
    const { fetchMock } = stubServer('local', ['two-sum'])
    const real = fetchMock.getMockImplementation()!
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/progress') await held
      return real(url, init)
    })
    await renderApp()

    expect(ctx.isLoaded).toBe(false)
    expect(ctx.syncStatus).toBe('syncing')

    await act(async () => release())
    expect(ctx.isLoaded).toBe(true)
    expect(ctx.isCompleted('two-sum')).toBe(true)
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

describe('CompletionProvider in vercel mode, signed in', () => {
  beforeEach(() => {
    auth.user = { uid: 'alice', getIdToken: async () => ALICE_TOKEN }
  })

  const progressCalls = (fetchMock: ReturnType<typeof stubServer>['fetchMock']) =>
    fetchMock.mock.calls.filter(([url]) => url === '/api/progress')

  it("merges this browser's progress into the account through /api/progress with the ID token", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['from-browser', 'two-sum']))
    const { fetchMock, server } = stubServer('vercel', ['two-sum', 'from-account'])
    await renderApp()

    expect(ctx.syncStatus).toBe('synced')
    expect(ctx.isCompleted('from-browser')).toBe(true)
    expect(ctx.isCompleted('from-account')).toBe(true)
    expect([...server].sort()).toEqual(['from-account', 'from-browser', 'two-sum'])
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).sort()).toEqual(['from-account', 'from-browser', 'two-sum'])

    const calls = progressCalls(fetchMock)
    expect(calls.length).toBeGreaterThan(0)
    for (const [, init] of calls) {
      expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${ALICE_TOKEN}`)
      // The server takes the user from the token; the browser never names one.
      expect(String(init?.body ?? '')).not.toContain('alice')
    }
  })

  it('saves toggles and resets to the account and to localStorage', async () => {
    const { fetchMock, server } = stubServer('vercel')
    await renderApp()

    await act(async () => ctx.toggleCompletion('two-sum'))
    expect([...server]).toEqual(['two-sum'])
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(['two-sum'])
    expect(ctx.syncStatus).toBe('synced')

    await act(async () => ctx.resetProgress())
    expect(server.size).toBe(0)
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith('/api/progress', expect.objectContaining({ method: 'DELETE' }))
  })

  it('keeps the change in this browser and reports offline when the server rejects it', async () => {
    const { fetchMock } = stubServer('vercel')
    await renderApp()
    fetchMock.mockImplementationOnce(async () => new Response('boom', { status: 500 }))

    await act(async () => ctx.toggleCompletion('two-sum'))
    expect(ctx.isCompleted('two-sum')).toBe(true)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(['two-sum'])
    expect(ctx.syncStatus).toBe('offline')
  })

  it('keeps toggles made while the sign-in sync is still loading, and saves them after the sync', async () => {
    const { fetchMock, server } = stubServer('vercel', ['two-sum'])
    const real = fetchMock.getMockImplementation()!
    let release!: () => void
    fetchMock.mockImplementationOnce(async (url: string, init?: RequestInit) => real(url, init)) // /api/config
    fetchMock.mockImplementationOnce(async (url: string, init?: RequestInit) => {
      await new Promise<void>((resolve) => (release = resolve))
      return real(url, init)
    })
    await renderApp()
    expect(ctx.syncStatus).toBe('syncing')

    // Before the account's progress arrives: complete one question, and un-complete one the account has.
    await act(async () => {
      ctx.toggleCompletion('lru-cache')
      ctx.toggleCompletion('two-sum') // not shown yet, so this marks it...
      ctx.toggleCompletion('two-sum') // ...and this un-marks it
    })
    await act(async () => release())

    expect(ctx.isCompleted('two-sum')).toBe(false)
    expect(ctx.isCompleted('lru-cache')).toBe(true)
    expect([...server]).toEqual(['lru-cache'])
    expect(ctx.syncStatus).toBe('synced')
  })

  it("forgets the account's progress, in memory and in this browser, on sign-out", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['from-browser']))
    stubServer('vercel', ['from-account'])
    await renderApp()
    expect(ctx.isCompleted('from-account')).toBe(true)

    auth.user = null
    await renderApp()
    expect(ctx.isCompleted('from-account')).toBe(false)
    expect(ctx.isCompleted('from-browser')).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(ctx.syncStatus).toBe('local')

    // Working on signed out keeps only what is done from now on.
    await act(async () => ctx.toggleCompletion('two-sum'))
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(['two-sum'])
  })

  it("does not carry one account's progress into the next account to sign in", async () => {
    const { server } = stubServer('vercel', ['from-alice'])
    await renderApp()

    auth.user = null
    await renderApp()
    server.clear() // bob's account is empty
    auth.user = { uid: 'bob', getIdToken: async () => ALICE_TOKEN }
    await renderApp()

    expect(ctx.syncStatus).toBe('synced')
    expect(ctx.isCompleted('from-alice')).toBe(false)
    expect(server.size).toBe(0)
  })

  it("drops the previous account's progress when a different account signs in directly", async () => {
    const { server } = stubServer('vercel', ['from-alice'])
    await renderApp()

    server.clear()
    auth.user = { uid: 'bob', getIdToken: async () => ALICE_TOKEN }
    await renderApp()

    expect(ctx.isCompleted('from-alice')).toBe(false)
    expect(server.size).toBe(0)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual([])
  })

  it('reports offline and keeps local progress when the account cannot be loaded', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(['from-browser']))
    auth.user = { uid: 'alice', getIdToken: async () => 'expired-token' }
    stubServer('vercel', ['from-account'])
    await renderApp()

    expect(ctx.syncStatus).toBe('offline')
    expect(ctx.isCompleted('from-browser')).toBe(true)
    expect(ctx.isCompleted('from-account')).toBe(false)
  })
})
