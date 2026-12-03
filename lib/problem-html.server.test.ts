// @vitest-environment node
import { expect, it } from 'vitest'
import { sanitizeProblemHtml } from '@/lib/problem-html'

it('fails closed without a DOM instead of throwing or passing HTML through', () => {
  expect(sanitizeProblemHtml('<p>x</p><script>alert(1)</script>')).toBe('')
})
