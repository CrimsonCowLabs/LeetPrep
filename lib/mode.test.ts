import { describe, expect, it } from 'vitest'
import { getLeetPrepMode, parseLeetPrepMode } from './mode'

describe('parseLeetPrepMode', () => {
  it('defaults to vercel when unset or empty', () => {
    expect(parseLeetPrepMode(undefined)).toBe('vercel')
    expect(parseLeetPrepMode('')).toBe('vercel')
  })

  it('accepts local and vercel', () => {
    expect(parseLeetPrepMode('local')).toBe('local')
    expect(parseLeetPrepMode('vercel')).toBe('vercel')
  })

  it('throws a descriptive error for any other value', () => {
    expect(() => parseLeetPrepMode('Local')).toThrow(/LEETPREP_MODE.*"Local"/)
    expect(() => parseLeetPrepMode('docker')).toThrow(/local.*vercel/)
  })
})

describe('getLeetPrepMode', () => {
  it('reads LEETPREP_MODE from the given environment', () => {
    expect(getLeetPrepMode({ LEETPREP_MODE: 'local' })).toBe('local')
    expect(getLeetPrepMode({})).toBe('vercel')
    expect(() => getLeetPrepMode({ LEETPREP_MODE: 'nope' })).toThrow()
  })
})
