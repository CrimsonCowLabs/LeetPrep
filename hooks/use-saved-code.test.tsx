// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ user: null as { uid: string; getIdToken: () => Promise<string> } | null }))
vi.mock('@/components/auth-provider', () => ({ useAuth: () => ({ user: auth.user }) }))

import { ModeProvider } from '@/components/mode-provider'
import { STUB_ID_TOKEN, stubCodeServer } from '@/test/stub-code-server'
import { LANGUAGES } from '@/lib/languages'
import { getStarterCode } from '@/lib/starter-code'
import { useSavedCode } from './use-saved-code'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const STORAGE_KEY = 'saved-code-v1'

let ctx: ReturnType<typeof useSavedCode>

function Probe() {
  ctx = useSavedCode()
  return null
}

let container: HTMLDivElement
let root: Root

async function renderApp() {
  await act(async () => {
    root.render(
      <ModeProvider>
        <Probe />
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

describe('useSavedCode in local mode', () => {
  it('loads saved code from /api/code, not localStorage', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ 'from-browser': { language: 'python', code: 'browser' } }))
    stubCodeServer('local', { 'two-sum': { language: 'go', code: 'package main' } })
    await renderApp()

    expect(ctx.isLoaded).toBe(true)
    expect(ctx.getSavedCode('two-sum')).toEqual({ language: 'go', code: 'package main' })
    expect(ctx.getSavedCode('from-browser')).toBeNull()
    expect(ctx.syncStatus).toBe('synced')
  })

  it('reports syncing while saved code is loading from /api/code', async () => {
    const { fetchMock } = stubCodeServer('local', { 'two-sum': { language: 'go', code: 'package main' } })
    const real = fetchMock.getMockImplementation()!
    let release!: () => void
    const held = new Promise<void>((resolve) => (release = resolve))
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/code' && (init?.method ?? 'GET') === 'GET') await held
      return real(url, init)
    })
    await renderApp()

    expect(ctx.isLoaded).toBe(false)
    expect(ctx.syncStatus).toBe('syncing')

    await act(async () => release())
    expect(ctx.isLoaded).toBe(true)
    expect(ctx.syncStatus).toBe('synced')
  })

  it('saves code per question through /api/code without writing localStorage', async () => {
    const { server } = stubCodeServer('local')
    await renderApp()

    await act(async () => {
      ctx.saveCode('two-sum', 'python', 'print(1)')
      ctx.saveCode('lru-cache', 'go', 'package main')
    })
    expect(ctx.getSavedCode('two-sum')).toEqual({ language: 'python', code: 'print(1)' })
    expect(server).toEqual({
      'two-sum': { language: 'python', code: 'print(1)' },
      'lru-cache': { language: 'go', code: 'package main' },
    })
    expect(ctx.syncStatus).toBe('synced')
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('does not send code the server already has', async () => {
    const { puts } = stubCodeServer('local', { 'two-sum': { language: 'python', code: 'print(1)' } })
    await renderApp()

    await act(async () => ctx.saveCode('two-sum', 'python', 'print(1)'))
    expect(puts()).toHaveLength(0)
  })

  it('saves a revert made while the previous write is still in flight', async () => {
    const { fetchMock, server } = stubCodeServer('local', { 'two-sum': { language: 'python', code: 'P' } })
    await renderApp()
    const real = fetchMock.getMockImplementation()!
    let release!: () => void
    fetchMock.mockImplementationOnce(async (url: string, init?: RequestInit) => {
      await new Promise<void>((resolve) => (release = resolve))
      return real(url, init)
    })

    await act(async () => {
      ctx.saveCode('two-sum', 'python', 'X')
      ctx.saveCode('two-sum', 'python', 'P') // typed, then undone before X landed
    })
    await act(async () => release())
    expect(server['two-sum']).toEqual({ language: 'python', code: 'P' })
  })

  it('keeps the edit, reports offline and retries on the next save when the server rejects it', async () => {
    const { fetchMock, server } = stubCodeServer('local')
    await renderApp()
    fetchMock.mockImplementationOnce(async () => new Response('boom', { status: 500 }))

    await act(async () => ctx.saveCode('two-sum', 'python', 'print(1)'))
    expect(ctx.getSavedCode('two-sum')).toEqual({ language: 'python', code: 'print(1)' })
    expect(ctx.syncStatus).toBe('offline')
    expect(server['two-sum']).toBeUndefined()

    // Another question saving fine doesn't hide the failure.
    await act(async () => ctx.saveCode('lru-cache', 'go', 'package main'))
    expect(ctx.syncStatus).toBe('offline')

    await act(async () => ctx.saveCode('two-sum', 'python', 'print(1)'))
    expect(server['two-sum']).toEqual({ language: 'python', code: 'print(1)' })
    expect(ctx.syncStatus).toBe('synced')
  })

  it('reports offline and saves nothing when saved code cannot be loaded', async () => {
    const { fetchMock, puts } = stubCodeServer('local', { 'two-sum': { language: 'python', code: 'keep me' } })
    const real = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      url === '/api/code' && (init?.method ?? 'GET') === 'GET' ? new Response('boom', { status: 500 }) : real(url, init),
    )
    await renderApp()

    expect(ctx.syncStatus).toBe('offline')
    // The editor would autosave its template here; that must not clobber the server's code.
    await act(async () => ctx.saveCode('two-sum', 'python', '# template'))
    expect(puts()).toHaveLength(0)
  })
})

describe('useSavedCode in vercel mode', () => {
  it('keeps using localStorage and never calls /api/code', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ 'from-browser': { language: 'python', code: 'browser' } }))
    const { fetchMock } = stubCodeServer('vercel')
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

describe('useSavedCode in vercel mode, signed in', () => {
  beforeEach(() => {
    auth.user = { uid: 'alice', getIdToken: async () => STUB_ID_TOKEN }
  })

  it("merges this browser's code into the account through /api/code, local edits winning", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        'two-sum': { language: 'python', code: 'newer' },
        broken: { code: 42 },
      }),
    )
    const { server, puts } = stubCodeServer('vercel', {
      'two-sum': { language: 'python', code: 'older' },
      'lru-cache': { language: 'go', code: 'package main' },
    })
    await renderApp()

    expect(ctx.syncStatus).toBe('synced')
    expect(ctx.getSavedCode('two-sum')).toEqual({ language: 'python', code: 'newer' })
    expect(ctx.getSavedCode('lru-cache')).toEqual({ language: 'go', code: 'package main' })
    expect(server['two-sum']).toEqual({ language: 'python', code: 'newer' })
    expect(server.broken).toBeUndefined()
    expect(puts()).toHaveLength(1)
    for (const [, init] of puts()) {
      expect(String(init?.body)).not.toContain('alice') // the server takes the user from the token
    }
  })

  it('saves each edit to the account and to localStorage', async () => {
    const { server, puts } = stubCodeServer('vercel')
    await renderApp()

    await act(async () => ctx.saveCode('two-sum', 'go', 'package main'))
    expect(server['two-sum']).toEqual({ language: 'go', code: 'package main' })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({ 'two-sum': { language: 'go', code: 'package main' } })
    expect(ctx.syncStatus).toBe('synced')

    await act(async () => ctx.saveCode('two-sum', 'go', 'package main'))
    expect(puts()).toHaveLength(1) // unchanged code isn't sent again
  })

  it("forgets the account's code, in memory and in this browser, on sign-out", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ 'two-sum': { language: 'python', code: 'mine' } }))
    stubCodeServer('vercel', { 'lru-cache': { language: 'go', code: 'account' } })
    await renderApp()
    expect(ctx.getSavedCode('lru-cache')).toEqual({ language: 'go', code: 'account' })

    auth.user = null
    await renderApp()
    expect(ctx.getSavedCode('lru-cache')).toBeNull()
    expect(ctx.getSavedCode('two-sum')).toBeNull()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(ctx.syncStatus).toBe('local')

    // Working on signed out keeps only what is saved from now on.
    await act(async () => ctx.saveCode('valid-sudoku', 'python', 'after'))
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({ 'valid-sudoku': { language: 'python', code: 'after' } })
  })

  it("does not carry one account's code into the next account to sign in", async () => {
    const { server } = stubCodeServer('vercel', { 'lru-cache': { language: 'go', code: 'alice' } })
    await renderApp()

    auth.user = null
    await renderApp()
    for (const key of Object.keys(server)) delete server[key] // bob's account is empty
    auth.user = { uid: 'bob', getIdToken: async () => STUB_ID_TOKEN }
    await renderApp()

    expect(ctx.getSavedCode('lru-cache')).toBeNull()
    expect(server).toEqual({})
  })

  it('drops the previous account\'s code when a different account signs in directly', async () => {
    const { server } = stubCodeServer('vercel', { 'lru-cache': { language: 'go', code: 'alice' } })
    await renderApp()

    for (const key of Object.keys(server)) delete server[key]
    auth.user = { uid: 'bob', getIdToken: async () => STUB_ID_TOKEN }
    await renderApp()

    expect(ctx.getSavedCode('lru-cache')).toBeNull()
    expect(server).toEqual({})
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{}')
  })

  it("never lets an untouched template overwrite the account's code on sign-in", async () => {
    auth.user = null
    stubCodeServer('vercel', { 'two-sum': { language: 'python', code: 'account solution' } })
    await renderApp()
    // Signed out, the editor opens two questions and autosaves their templates.
    await act(async () => {
      ctx.saveCode('two-sum', 'python', '# template', { template: true })
      ctx.saveCode('lru-cache', 'go', '// template', { template: true })
    })

    auth.user = { uid: 'alice', getIdToken: async () => STUB_ID_TOKEN }
    const { server, puts } = stubCodeServer('vercel', { 'two-sum': { language: 'python', code: 'account solution' } })
    await renderApp()

    expect(ctx.syncStatus).toBe('synced')
    expect(ctx.getSavedCode('two-sum')).toEqual({ language: 'python', code: 'account solution' })
    expect(server['two-sum']).toEqual({ language: 'python', code: 'account solution' })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)['two-sum']).toEqual({ language: 'python', code: 'account solution' })
    // A template for a question the account has no code for stays, as before.
    expect(ctx.getSavedCode('lru-cache')).toMatchObject({ language: 'go', code: '// template' })
    expect(puts().map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { questionId: 'lru-cache', language: 'go', code: '// template' },
    ])
  })

  it("never lets an unmarked template, saved before templates were marked, overwrite the account's code", async () => {
    const pythonTemplate = LANGUAGES.find((l) => l.id === 'python')!.template
    const starter = getStarterCode('two-integer-sum', 'java')
    const editedStarter = getStarterCode('valid-sudoku', 'python').replace('pass', 'return True')
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        'Two Sum': { language: 'java', code: starter },
        'Valid Sudoku': { language: 'python', code: editedStarter },
        'LRU Cache': { language: 'python', code: pythonTemplate },
        'Word Search': { language: 'python', code: pythonTemplate },
      }),
    )
    const { server, puts } = stubCodeServer('vercel', {
      'Two Sum': { language: 'python', code: 'account solution' },
      'Valid Sudoku': { language: 'python', code: 'account sudoku' },
      'LRU Cache': { language: 'go', code: 'account cache' },
    })
    await renderApp()

    expect(ctx.syncStatus).toBe('synced')
    expect(ctx.getSavedCode('Two Sum')).toEqual({ language: 'python', code: 'account solution' })
    expect(ctx.getSavedCode('LRU Cache')).toEqual({ language: 'go', code: 'account cache' })
    // Edited code still wins, and a template for a question the account has no code for stays.
    expect(ctx.getSavedCode('Valid Sudoku')).toEqual({ language: 'python', code: editedStarter })
    expect(ctx.getSavedCode('Word Search')).toEqual({ language: 'python', code: pythonTemplate })
    expect(server['Two Sum']).toEqual({ language: 'python', code: 'account solution' })
    expect(server['LRU Cache']).toEqual({ language: 'go', code: 'account cache' })
    expect(puts().map(([, init]) => JSON.parse(String(init?.body)).questionId).sort()).toEqual(['Valid Sudoku', 'Word Search'])
  })

  it('still lets edited code overwrite the account on sign-in, even if it was a template earlier', async () => {
    auth.user = null
    stubCodeServer('vercel')
    await renderApp()
    await act(async () => ctx.saveCode('two-sum', 'python', '# template', { template: true }))
    await act(async () => ctx.saveCode('two-sum', 'python', 'my edit'))

    auth.user = { uid: 'alice', getIdToken: async () => STUB_ID_TOKEN }
    const { server } = stubCodeServer('vercel', { 'two-sum': { language: 'python', code: 'account solution' } })
    await renderApp()

    expect(ctx.getSavedCode('two-sum')).toEqual({ language: 'python', code: 'my edit' })
    expect(server['two-sum']).toEqual({ language: 'python', code: 'my edit' })
  })

  it('reports offline and keeps code in this browser when the account rejects the token', async () => {
    auth.user = { uid: 'alice', getIdToken: async () => 'expired-token' }
    const { puts } = stubCodeServer('vercel', { 'two-sum': { language: 'go', code: 'account' } })
    await renderApp()

    expect(ctx.syncStatus).toBe('offline')
    await act(async () => ctx.saveCode('two-sum', 'python', 'local edit'))
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({ 'two-sum': { language: 'python', code: 'local edit' } })
    expect(puts()).toHaveLength(0)
  })
})
