import { describe, expect, it } from 'vitest'
import { transpileTypeScript } from '@/lib/js-runner/transpile'
import { getStarterCode } from './starter-code'

// Runs code the way the browser sandbox does: as a function body with an injected console.
function run(js: string): unknown {
  return new Function('console', js)({ log: () => {} })
}

// Real problem slugs that have no hand-written template (`minimum-stack` is listed, but without a signature).
const UNKNOWN_SLUGS = ['two-sum', 'valid-anagram', 'lru-cache', '4sum', 'merge-k-sorted-lists', 'binary-tree-maximum-path-sum', 'minimum-stack']

describe('getStarterCode for a slug without a hand-written template', () => {
  it.each(UNKNOWN_SLUGS)('gives JavaScript for %s that runs', (slug) => {
    expect(() => run(getStarterCode(slug, 'javascript'))).not.toThrow()
  })

  it.each(UNKNOWN_SLUGS)('gives TypeScript for %s that transpiles and runs', (slug) => {
    const result = transpileTypeScript(getStarterCode(slug, 'typescript'))
    if (!result.ok) throw new Error(result.error)
    expect(() => run(result.code)).not.toThrow()
  })

  it.each([
    ['two-sum', 'twoSum'],
    ['lru-cache', 'lruCache'],
    ['4sum', '_4sum'],
  ])('names the JavaScript function for %s %s, ready to call', (slug, name) => {
    expect(run(`${getStarterCode(slug, 'javascript')}\nreturn ${name}()`)).toBeUndefined()
  })
})

describe('getStarterCode for a slug with a listed signature', () => {
  it('keeps its parameters', () => {
    expect(getStarterCode('valid-palindrome', 'javascript')).toBe(
      '/**\n * @param {s: string}\n * @return {boolean}\n */\nvar validPalindrome = function(s) {\n    \n};',
    )
  })
})
