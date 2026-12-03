// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))
vi.mock('@/components/auth-provider', () => ({ useAuth: () => ({ user: null }) }))

import { ModeProvider } from '@/components/mode-provider'
import { SAVE_DEBOUNCE_MS, useSavedCode } from './use-saved-code'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const STORAGE_KEY = 'saved-code-v1'

type Entry = { language: string; code: string }

let ctx: ReturnType<typeof useSavedCode>

function Probe() {
  ctx = useSavedCode()
  return null
}

let container: HTMLDivElement
let root: Root

/** A fake server: `/api/config` answers `mode`, `/api/code` behaves like the real route. */
function stubServer(mode: 'local' | 'vercel', initial: Record<string, Entry> = {}) {
  const server: Record<string, Entry> = { ...initial }
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/config') return new Response(JSON.stringify({ mode }))
    if (url === '/api/code') {
      if ((init?.method ?? 'GET') === 'PUT') {
        const { questionId, language, code } = JSON.parse(String(init?.body))
        server[questionId] = { language, code }
        return new Response(JSON.stringify({ savedCode: { [questionId]: server[questionId] } }))
      }
      return new Response(JSON.stringify({ savedCode: server }))
    }
    throw new Error(`unexpected fetch ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  const puts = () => fetchMock.mock.calls.filter(([url, init]) => url === '/api/code' && init?.method === 'PUT')
  return { fetchMock, server, puts }
}

async function renderApp() {
  await act(async () => {
    root.render(
      <ModeProvider>
        <Probe />
      </ModeProvider>,
    )
  })
}

/** Lets the debounce timer fire and the resulting request settle. */
async function waitForDebounce() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS)
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  localStorage.clear()
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('useSavedCode in local mode', () => {
  it('loads saved code from /api/code, not localStorage', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ 'from-browser': { language: 'python', code: 'browser' } }))
    stubServer('local', { 'two-sum': { language: 'go', code: 'package main' } })
    await renderApp()

    expect(ctx.isLoaded).toBe(true)
    expect(ctx.getSavedCode('two-sum')).toEqual({ language: 'go', code: 'package main' })
    expect(ctx.getSavedCode('from-browser')).toBeNull()
    expect(ctx.syncStatus).toBe('synced')
  })

  it('debounces saves into one request with the latest code, without writing localStorage', async () => {
    const { server, puts } = stubServer('local')
    await renderApp()

    await act(async () => {
      ctx.saveCode('two-sum', 'python', 'p')
      ctx.saveCode('two-sum', 'python', 'pr')
      ctx.saveCode('two-sum', 'python', 'print(1)')
    })
    expect(ctx.getSavedCode('two-sum')).toEqual({ language: 'python', code: 'print(1)' })
    expect(puts()).toHaveLength(0)

    await waitForDebounce()
    expect(puts()).toHaveLength(1)
    expect(server['two-sum']).toEqual({ language: 'python', code: 'print(1)' })
    expect(ctx.syncStatus).toBe('synced')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('persists resetting a question to its template', async () => {
    const { server } = stubServer('local', { 'two-sum': { language: 'python', code: 'my attempt' } })
    await renderApp()

    await act(async () => ctx.saveCode('two-sum', 'python', '# template'))
    await waitForDebounce()
    expect(server['two-sum']).toEqual({ language: 'python', code: '# template' })
  })

  it('does not send code the server already has', async () => {
    const { puts } = stubServer('local', { 'two-sum': { language: 'python', code: 'print(1)' } })
    await renderApp()

    await act(async () => {
      ctx.saveCode('two-sum', 'python', 'print(2)')
      ctx.saveCode('two-sum', 'python', 'print(1)') // typed, then undone
    })
    await waitForDebounce()
    expect(puts()).toHaveLength(0)
  })

  it('saves different questions independently', async () => {
    const { server, puts } = stubServer('local')
    await renderApp()

    await act(async () => {
      ctx.saveCode('two-sum', 'python', 'a')
      ctx.saveCode('lru-cache', 'go', 'b')
    })
    await waitForDebounce()
    expect(puts()).toHaveLength(2)
    expect(server).toEqual({ 'two-sum': { language: 'python', code: 'a' }, 'lru-cache': { language: 'go', code: 'b' } })
  })

  it('keeps the edit, reports offline and retries on the next save when the server rejects it', async () => {
    const { fetchMock, server } = stubServer('local')
    await renderApp()
    fetchMock.mockImplementationOnce(async () => new Response('boom', { status: 500 }))

    await act(async () => ctx.saveCode('two-sum', 'python', 'print(1)'))
    await waitForDebounce()
    expect(ctx.getSavedCode('two-sum')).toEqual({ language: 'python', code: 'print(1)' })
    expect(ctx.syncStatus).toBe('offline')
    expect(server['two-sum']).toBeUndefined()

    await act(async () => ctx.saveCode('two-sum', 'python', 'print(1)'))
    await waitForDebounce()
    expect(server['two-sum']).toEqual({ language: 'python', code: 'print(1)' })
    expect(ctx.syncStatus).toBe('synced')
  })

  it('sends a pending save straight away when the editor goes away', async () => {
    const { server, puts } = stubServer('local')
    await renderApp()

    await act(async () => ctx.saveCode('two-sum', 'python', 'print(1)'))
    await act(async () => root.unmount())
    expect(puts()).toHaveLength(1)
    expect(puts()[0][1]).toEqual(expect.objectContaining({ keepalive: true }))
    expect(server['two-sum']).toEqual({ language: 'python', code: 'print(1)' })
    root = createRoot(container) // afterEach unmounts again
  })

  it('reports offline and saves nothing when saved code cannot be loaded', async () => {
    const { fetchMock, puts } = stubServer('local', { 'two-sum': { language: 'python', code: 'keep me' } })
    const real = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      url === '/api/code' && (init?.method ?? 'GET') === 'GET' ? new Response('boom', { status: 500 }) : real(url, init),
    )
    await renderApp()

    expect(ctx.syncStatus).toBe('offline')
    // The editor would autosave its template here; that must not clobber the server's code.
    await act(async () => ctx.saveCode('two-sum', 'python', '# template'))
    await waitForDebounce()
    expect(puts()).toHaveLength(0)
  })
})

describe('useSavedCode in vercel mode', () => {
  it('keeps using localStorage and never calls /api/code', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ 'from-browser': { language: 'python', code: 'browser' } }))
    const { fetchMock } = stubServer('vercel')
    await renderApp()

    expect(ctx.isLoaded).toBe(true)
    expect(ctx.getSavedCode('from-browser')).toEqual({ language: 'python', code: 'browser' })
    expect(ctx.syncStatus).toBe('local')

    await act(async () => ctx.saveCode('two-sum', 'go', 'package main'))
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({
      'from-browser': { language: 'python', code: 'browser' },
      'two-sum': { language: 'go', code: 'package main' },
    })

    expect(fetchMock).not.toHaveBeenCalledWith('/api/code', expect.anything())
  })
})
