// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiFetch, readStoredJson, switchAccount } from './use-synced-store'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('apiFetch', () => {
  it('sends uncached requests with no auth header when there is no user', async () => {
    const fetchMock = vi.fn(async () => Response.json({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    const res = await apiFetch('/api/progress', null)

    expect(await res.json()).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledWith('/api/progress', { cache: 'no-store', headers: {} })
  })

  it("adds the user's ID token to the caller's headers and init", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    const user = { getIdToken: async () => 'id-token' }

    await apiFetch('/api/code', user, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' })

    expect(fetchMock).toHaveBeenCalledWith('/api/code', {
      cache: 'no-store',
      method: 'PUT',
      body: '{}',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer id-token' },
    })
  })

  it('throws when the server does not answer ok', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('boom', { status: 500 })))

    await expect(apiFetch('/api/code', null)).rejects.toThrow('/api/code responded 500')
  })
})

describe('readStoredJson', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('returns null when nothing is stored', () => {
    expect(readStoredJson('key', 'Failed')).toBeNull()
    expect(console.error).not.toHaveBeenCalled()
  })

  it('returns the parsed value, passed through parse', () => {
    localStorage.setItem('key', JSON.stringify(['a', 'b']))

    expect(readStoredJson('key', 'Failed')).toEqual(['a', 'b'])
    expect(readStoredJson('key', 'Failed', (json) => new Set(json as string[]))).toEqual(new Set(['a', 'b']))
  })

  it('logs and returns null when the stored value is corrupt or parse throws', () => {
    localStorage.setItem('key', '{not json')
    expect(readStoredJson('key', 'Failed to load')).toBeNull()
    expect(console.error).toHaveBeenCalledWith('Failed to load', expect.any(SyntaxError))

    localStorage.setItem('key', '5')
    expect(readStoredJson('key', 'Failed to load', (json) => new Set(json as string[]))).toBeNull()
    expect(console.error).toHaveBeenCalledTimes(2)
  })
})

describe('switchAccount', () => {
  it('keeps the stored copy when no account was held, or the same one signs in again', () => {
    localStorage.setItem('key', 'data')
    const ref = { current: null as string | null }

    expect(switchAccount(ref, 'alice', 'key')).toBe(false)
    expect(switchAccount(ref, 'alice', 'key')).toBe(false)
    expect(ref.current).toBe('alice')
    expect(localStorage.getItem('key')).toBe('data')
  })

  it("drops the previous account's stored copy on sign-out or a switch", () => {
    const ref = { current: 'alice' as string | null }
    localStorage.setItem('key', 'data')

    expect(switchAccount(ref, 'bob', 'key')).toBe(true)
    expect(ref.current).toBe('bob')
    expect(localStorage.getItem('key')).toBeNull()

    localStorage.setItem('key', 'data')
    expect(switchAccount(ref, null, 'key')).toBe(true)
    expect(ref.current).toBeNull()
    expect(localStorage.getItem('key')).toBeNull()
  })
})
