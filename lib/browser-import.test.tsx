// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('canvas-confetti', () => ({ default: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))
vi.mock('@/components/auth-provider', () => ({ useAuth: () => ({ user: null }) }))

import { ModeProvider } from '@/components/mode-provider'
import { CompletionProvider, useCompletion } from '@/hooks/use-completion'
import { useSavedCode } from '@/hooks/use-saved-code'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const PROGRESS_KEY = 'completed-questions-v1'
const CODE_KEY = 'saved-code-v1'

type Entry = { language: string; code: string }

let completion: ReturnType<typeof useCompletion>
let savedCode: ReturnType<typeof useSavedCode>

function Probe() {
  completion = useCompletion()
  savedCode = useSavedCode()
  return null
}

let root: Root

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

/**
 * A fake server holding progress and code, whose `/api/import` behaves like the
 * real route: it imports only into an empty server, and only on the first attempt.
 */
function stubServer(
  mode: 'local' | 'vercel',
  initial: { completed?: string[]; savedCode?: Record<string, Entry> } = {},
  { importResponse }: { importResponse?: () => Promise<Response> } = {},
) {
  const server = {
    completed: new Set(initial.completed ?? []),
    savedCode: { ...initial.savedCode } as Record<string, Entry>,
    importAttempted: false,
  }
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url === '/api/config') return new Response(JSON.stringify({ mode }))
    if (url === '/api/import' && method === 'POST') {
      if (importResponse) return importResponse()
      const data = JSON.parse(String(init?.body)) as { completed: string[]; savedCode: Record<string, Entry> }
      const empty = server.completed.size === 0 && Object.keys(server.savedCode).length === 0
      const imported = !server.importAttempted && empty
      server.importAttempted = true
      if (imported) {
        data.completed.forEach((id) => server.completed.add(id))
        Object.assign(server.savedCode, data.savedCode)
      }
      return new Response(JSON.stringify({ imported }))
    }
    if (url === '/api/progress' && method === 'GET') {
      return new Response(JSON.stringify({ completed: [...server.completed] }))
    }
    if (url === '/api/code' && method === 'GET') return new Response(JSON.stringify({ savedCode: server.savedCode }))
    if (url === '/api/code' && method === 'PUT') {
      const { questionId, language, code } = JSON.parse(String(init?.body))
      server.savedCode[questionId] = { language, code }
      return new Response(JSON.stringify({ savedCode: { [questionId]: { language, code } } }))
    }
    throw new Error(`unexpected fetch ${method} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  const calls = (url: string) => fetchMock.mock.calls.filter(([u]) => u === url)
  return { fetchMock, server, calls }
}

/** Lets the import's retry delays (250 ms, then 500 ms) pass. */
async function waitOutRetries() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 900)))
}

function storeInBrowser(completed: string[], code: Record<string, Entry>) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(completed))
  localStorage.setItem(CODE_KEY, JSON.stringify(code))
}

beforeEach(() => {
  localStorage.clear()
  root = createRoot(document.createElement('div'))
})

afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('importing localStorage in local mode', () => {
  it('copies browser progress and code to an empty server, then shows it', async () => {
    storeInBrowser(['two-sum'], { 'two-sum': { language: 'python', code: 'print(1)' } })
    const { server } = stubServer('local')
    await renderApp()

    expect([...server.completed]).toEqual(['two-sum'])
    expect(server.savedCode).toEqual({ 'two-sum': { language: 'python', code: 'print(1)' } })
    expect(completion.isCompleted('two-sum')).toBe(true)
    expect(savedCode.getSavedCode('two-sum')).toEqual({ language: 'python', code: 'print(1)' })
  })

  it('leaves the localStorage data in place', async () => {
    storeInBrowser(['two-sum'], { 'two-sum': { language: 'python', code: 'print(1)' } })
    stubServer('local')
    await renderApp()

    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)!)).toEqual(['two-sum'])
    expect(JSON.parse(localStorage.getItem(CODE_KEY)!)).toEqual({ 'two-sum': { language: 'python', code: 'print(1)' } })
  })

  it('imports nothing when the server already has data', async () => {
    storeInBrowser(['two-sum'], { 'two-sum': { language: 'python', code: 'print(1)' } })
    const { server } = stubServer('local', { savedCode: { 'lru-cache': { language: 'go', code: 'package main' } } })
    await renderApp()

    expect(server.completed.size).toBe(0)
    expect(server.savedCode).toEqual({ 'lru-cache': { language: 'go', code: 'package main' } })
    expect(completion.isCompleted('two-sum')).toBe(false)
    expect(savedCode.getSavedCode('two-sum')).toBeNull()
  })

  it('does not send the import again on later loads in the same browser', async () => {
    storeInBrowser(['two-sum'], {})
    stubServer('local')
    await renderApp()
    act(() => root.unmount())

    root = createRoot(document.createElement('div'))
    const { calls } = stubServer('local')
    await renderApp()
    expect(calls('/api/import')).toHaveLength(0)
  })

  it('does not call the import API when the browser has nothing stored', async () => {
    const { calls } = stubServer('local')
    await renderApp()
    expect(calls('/api/import')).toHaveLength(0)
    expect(completion.isLoaded).toBe(true)
  })

  it('skips malformed localStorage entries and imports the rest', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(['two-sum', 3, '']))
    localStorage.setItem(
      CODE_KEY,
      JSON.stringify({ 'two-sum': { language: 'python', code: 'print(1)' }, broken: { language: 'go' }, junk: 'x' }),
    )
    const { server } = stubServer('local')
    await renderApp()

    expect([...server.completed]).toEqual(['two-sum'])
    expect(server.savedCode).toEqual({ 'two-sum': { language: 'python', code: 'print(1)' } })
    expect(warn).toHaveBeenCalledWith(expect.any(String), ['broken', 'junk'])
  })

  it('treats unparseable localStorage as nothing stored', async () => {
    localStorage.setItem(PROGRESS_KEY, '{not json')
    const { calls } = stubServer('local')
    await renderApp()
    expect(calls('/api/import')).toHaveLength(0)
    expect(completion.isLoaded).toBe(true)
  })

  it('loads progress and code only after the import has answered, and saves nothing before', async () => {
    storeInBrowser(['two-sum'], {})
    let answer!: (res: Response) => void
    const { calls } = stubServer('local', {}, { importResponse: () => new Promise<Response>((r) => (answer = r)) })
    await renderApp()

    expect(calls('/api/import')).toHaveLength(1)
    expect(calls('/api/progress')).toHaveLength(0)
    expect(calls('/api/code')).toHaveLength(0)
    await act(async () => savedCode.saveCode('two-sum', 'python', 'template'))
    expect(calls('/api/code')).toHaveLength(0)

    await act(async () => answer(new Response(JSON.stringify({ imported: true }))))
    expect(calls('/api/progress')).toHaveLength(1)
    expect(calls('/api/code')).toHaveLength(1)
  })

  it('retries the import after a transient failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    storeInBrowser(['two-sum'], {})
    let failures = 1
    const { server, calls } = stubServer('local', {}, {
      importResponse: async () => {
        if (failures-- > 0) return new Response('boom', { status: 503 })
        server.completed.add('two-sum')
        return new Response(JSON.stringify({ imported: true }))
      },
    })
    await renderApp()
    await waitOutRetries()

    expect(calls('/api/import')).toHaveLength(2)
    expect(completion.isCompleted('two-sum')).toBe(true)
  })

  it('still loads from the server if the import keeps failing, and tries again next load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    storeInBrowser(['two-sum'], {})
    const failing = stubServer('local', {}, { importResponse: async () => new Response('boom', { status: 500 }) })
    await renderApp()
    await waitOutRetries()
    expect(failing.calls('/api/import')).toHaveLength(3)
    expect(savedCode.isLoaded).toBe(true)
    act(() => root.unmount())

    root = createRoot(document.createElement('div'))
    const { server } = stubServer('local')
    await renderApp()
    expect([...server.completed]).toEqual(['two-sum'])
  })
})

describe('in vercel mode', () => {
  it('never calls the import API', async () => {
    storeInBrowser(['two-sum'], { 'two-sum': { language: 'python', code: 'print(1)' } })
    const { calls } = stubServer('vercel')
    await renderApp()

    expect(calls('/api/import')).toHaveLength(0)
    expect(completion.isCompleted('two-sum')).toBe(true)
  })
})
