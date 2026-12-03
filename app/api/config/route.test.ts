import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('GET /api/config', () => {
  it('returns mode "local" when LEETPREP_MODE=local', async () => {
    vi.stubEnv('LEETPREP_MODE', 'local')
    const res = await GET()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ mode: 'local' })
  })

  it('returns mode "vercel" when LEETPREP_MODE=vercel', async () => {
    vi.stubEnv('LEETPREP_MODE', 'vercel')
    const res = await GET()
    expect(await res.json()).toEqual({ mode: 'vercel' })
  })

  it('defaults to mode "vercel" when LEETPREP_MODE is unset', async () => {
    vi.stubEnv('LEETPREP_MODE', undefined)
    const res = await GET()
    expect(await res.json()).toEqual({ mode: 'vercel' })
  })

  it('fails loudly on an invalid LEETPREP_MODE', async () => {
    vi.stubEnv('LEETPREP_MODE', 'cloud')
    await expect(GET()).rejects.toThrow(/Invalid LEETPREP_MODE "cloud"/)
  })

  it('is never cached, so the mode is read at request time', async () => {
    vi.stubEnv('LEETPREP_MODE', 'local')
    const res = await GET()
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})
