// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The factory runs only when '@/lib/firebase' is actually imported, so
// `firebaseLoaded` records whether Firebase was ever initialised.
const { firebaseLoaded, onAuthStateChanged, firebaseSignOut } = vi.hoisted(() => ({
  firebaseLoaded: vi.fn(),
  firebaseSignOut: vi.fn(async () => {}),
  onAuthStateChanged: vi.fn((_auth: unknown, cb: (user: null) => void) => {
    cb(null)
    return () => { }
  }),
}))

vi.mock('@/lib/firebase', () => {
  firebaseLoaded()
  return {
    auth: {},
    googleProvider: { setCustomParameters: vi.fn() },
    onAuthStateChanged,
    getRedirectResult: vi.fn(() => Promise.resolve(null)),
    signInWithPopup: vi.fn(),
    signInWithRedirect: vi.fn(),
    signOut: firebaseSignOut,
  }
})

import { ModeProvider, useLeetPrepMode } from './mode-provider'
import { AuthProvider, useAuth } from './auth-provider'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let snapshot: { mode: string | null; loading: boolean } | null = null
let authContext: ReturnType<typeof useAuth>

function Probe() {
  const { mode } = useLeetPrepMode()
  authContext = useAuth()
  const { loading } = authContext
  snapshot = { mode, loading }
  return null
}

let container: HTMLDivElement
let root: Root

function stubConfig(mode: string) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ mode })))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function renderApp() {
  await act(async () => {
    root.render(
      <ModeProvider>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </ModeProvider>,
    )
  })
}

beforeEach(() => {
  snapshot = null
  container = document.createElement('div')
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('AuthProvider', () => {
  it('reads the mode from /api/config at runtime', async () => {
    const fetchMock = stubConfig('local')
    await renderApp()
    expect(fetchMock).toHaveBeenCalledWith('/api/config', expect.anything())
    expect(snapshot).toEqual({ mode: 'local', loading: false })
  })

  it('never loads Firebase in local mode', async () => {
    stubConfig('local')
    await renderApp()
    expect(firebaseLoaded).not.toHaveBeenCalled()
    expect(onAuthStateChanged).not.toHaveBeenCalled()
  })

  it('initialises Firebase auth in vercel mode', async () => {
    stubConfig('vercel')
    await renderApp()
    expect(snapshot).toEqual({ mode: 'vercel', loading: false })
    expect(onAuthStateChanged).toHaveBeenCalled()
  })

  describe('signing out in vercel mode', () => {
    const ACCOUNT_DATA = {
      'completed-questions-v1': JSON.stringify(['two-sum']),
      'saved-code-v1': JSON.stringify({ 'two-sum': { language: 'python', code: 'print(1)' } }),
    }
    let reload: ReturnType<typeof vi.fn>

    beforeEach(() => {
      localStorage.clear()
      for (const [key, value] of Object.entries(ACCOUNT_DATA)) localStorage.setItem(key, value)
      reload = vi.fn()
      vi.stubGlobal('location', { ...window.location, reload })
    })

    it("leaves no progress or code from the account in this browser's storage", async () => {
      stubConfig('vercel')
      await renderApp()
      await act(async () => authContext.signOut())

      expect(firebaseSignOut).toHaveBeenCalled()
      expect(localStorage.getItem('completed-questions-v1')).toBeNull()
      expect(localStorage.getItem('saved-code-v1')).toBeNull()
      expect(reload).toHaveBeenCalled()
    })

    it('keeps the data when sign-out fails', async () => {
      stubConfig('vercel')
      firebaseSignOut.mockRejectedValueOnce(new Error('network'))
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      await renderApp()
      await act(async () => authContext.signOut())
      consoleError.mockRestore()

      expect(localStorage.getItem('completed-questions-v1')).toBe(ACCOUNT_DATA['completed-questions-v1'])
      expect(localStorage.getItem('saved-code-v1')).toBe(ACCOUNT_DATA['saved-code-v1'])
      expect(reload).not.toHaveBeenCalled()
    })
  })
})
