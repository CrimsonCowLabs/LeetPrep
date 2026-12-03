import { describe, expect, it } from 'vitest'
import { isValidProblemSlug, MAX_PROBLEM_SLUG_LENGTH } from '@/lib/problem-slug'

describe('isValidProblemSlug', () => {
  it.each(['two-sum', '3sum', 'lru-cache', 'a', 'median-of-two-sorted-arrays', 'n-queens-ii'])(
    'accepts %s',
    slug => {
      expect(isValidProblemSlug(slug)).toBe(true)
    }
  )

  it.each([
    '',
    'Two-Sum',
    'two_sum',
    'two sum',
    '-two-sum',
    'two-sum-',
    'two--sum',
    '../admin',
    'two-sum/',
    'two-sum?x=1',
    'two%2Dsum',
    'two-sum\n',
    'двa-sum',
  ])('rejects %j', slug => {
    expect(isValidProblemSlug(slug)).toBe(false)
  })

  it('bounds the length', () => {
    expect(isValidProblemSlug('a'.repeat(MAX_PROBLEM_SLUG_LENGTH))).toBe(true)
    expect(isValidProblemSlug('a'.repeat(MAX_PROBLEM_SLUG_LENGTH + 1))).toBe(false)
  })

  it('rejects non-strings', () => {
    expect(isValidProblemSlug(undefined)).toBe(false)
    expect(isValidProblemSlug(null)).toBe(false)
    expect(isValidProblemSlug(42)).toBe(false)
  })
})
