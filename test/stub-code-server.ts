import { vi } from 'vitest'

type Entry = { language: string; code: string }

/** The ID token the stub accepts in vercel mode. */
export const STUB_ID_TOKEN = 'stub-id-token'

/**
 * Stubs `fetch` with a fake server for client tests: `/api/config` answers `mode`,
 * `/api/code` behaves like the real route, holding saved code in `server` (in vercel
 * mode, only for requests carrying `STUB_ID_TOKEN`), and `/api/import` declines.
 */
export function stubCodeServer(mode: 'local' | 'vercel', initial: Record<string, Entry> = {}) {
  const server: Record<string, Entry> = { ...initial }
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/config') return new Response(JSON.stringify({ mode }))
    // The one-time localStorage import is covered in lib/browser-import.test.tsx; here it always declines.
    if (url === '/api/import') return new Response(JSON.stringify({ imported: false }))
    if (url === '/api/code') {
      const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization
      if (mode === 'vercel' && authorization !== `Bearer ${STUB_ID_TOKEN}`) {
        return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 })
      }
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
