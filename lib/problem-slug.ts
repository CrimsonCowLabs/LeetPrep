// LeetCode problem slugs ("two-sum", "3sum"): lowercase letters and digits in
// hyphen-separated words. Anything else is rejected before it reaches LeetCode
// or any cache keyed by slug.
export const MAX_PROBLEM_SLUG_LENGTH = 100

const PROBLEM_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isValidProblemSlug(slug: unknown): slug is string {
  return (
    typeof slug === 'string' &&
    slug.length <= MAX_PROBLEM_SLUG_LENGTH &&
    PROBLEM_SLUG.test(slug)
  )
}
