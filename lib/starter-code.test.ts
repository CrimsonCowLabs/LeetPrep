import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { transpileTypeScript } from '@/lib/js-runner/transpile'
import { getStarterCode, isStarterCode } from './starter-code'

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

const LANG_CODES = ['python', 'javascript', 'typescript', 'java', 'cpp', 'go', 'rust', 'ruby'] as const
const SLUGS = ['two-integer-sum', 'two-sum', '4sum', 'search-a-2d-matrix', 'reverse-linked-list', 'invert-binary-tree', 'minimum-stack', 'word-search-ii']

describe('isStarterCode', () => {
  it.each(LANG_CODES.flatMap((language) => SLUGS.map((slug) => [slug, language] as const)))(
    'recognises the starter code for %s in %s',
    (slug, language) => {
      expect(isStarterCode(getStarterCode(slug, language), language)).toBe(true)
    },
  )

  // What the editor saved before #21, when slugs without a listed signature got `*args` parameters.
  it.each([
    ['python', 'from typing import List\n\nclass Solution:\n    def twoSum(self, *args):\n        pass'],
    ['javascript', '/**\n * @param {*args}\n * @return {number}\n */\nvar lruCache = function(*args) {\n    \n};'],
    ['go', 'package main\n\nfunc 4sum() interface{} {\n    return nil\n}'],
  ])('recognises the earlier %s starter code for a slug without a listed signature', (language, code) => {
    expect(isStarterCode(code, language)).toBe(true)
  })

  it('recognises the starter code for every problem in the Blind 75/150/300 lists, in every language', () => {
    const slugs = new Set<string>()
    for (const list of ['blind75', 'blind150', 'blind300']) {
      const { questions } = JSON.parse(readFileSync(join(process.cwd(), 'public/Path', `${list}_scraped.json`), 'utf8'))
      for (const { problem_slug } of questions) if (problem_slug) slugs.add(problem_slug)
    }
    expect(slugs.size).toBeGreaterThan(200)
    const missed = [...slugs].flatMap((slug) =>
      LANG_CODES.filter((language) => !isStarterCode(getStarterCode(slug, language), language)).map((language) => `${slug} ${language}`),
    )
    expect(missed).toEqual([])
  })

  it('does not take starter code in one language for another', () => {
    expect(isStarterCode(getStarterCode('two-sum', 'typescript'), 'javascript')).toBe(false)
  })

  it.each([
    ['an edited body', (code: string) => code.replace('pass', 'return [0, 1]')],
    ['a trailing newline', (code: string) => `${code}\n`],
    ['changed indentation', (code: string) => code.replace('    pass', '  pass')],
  ])('does not recognise starter code with %s', (_, edit) => {
    expect(isStarterCode(edit(getStarterCode('two-integer-sum', 'python')), 'python')).toBe(false)
  })

  it('does not recognise code that is not starter code', () => {
    expect(isStarterCode('def solve(nums):\n    return sorted(nums)', 'python')).toBe(false)
    expect(isStarterCode('', 'python')).toBe(false)
    expect(isStarterCode(getStarterCode('two-sum', 'python'), 'kotlin')).toBe(false)
  })
})
