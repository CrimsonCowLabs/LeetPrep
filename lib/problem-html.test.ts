// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { sanitizeProblemHtml } from '@/lib/problem-html'

function render(html: string) {
  const el = document.createElement('div')
  el.innerHTML = sanitizeProblemHtml(html)
  return el
}

describe('sanitizeProblemHtml', () => {
  it('strips scripts', () => {
    const el = render('<p>hi</p><script>alert(1)</script>')
    expect(el.querySelector('script')).toBeNull()
    expect(el.textContent).toBe('hi')
  })

  it('strips event handlers', () => {
    const el = render('<img src="https://assets.leetcode.com/x.png" onerror="alert(1)"><p onclick="alert(1)">x</p>')
    expect(el.innerHTML).not.toMatch(/onerror|onclick/)
  })

  it('strips javascript: URLs', () => {
    const el = render('<a href="javascript:alert(1)">x</a><a href="JaVaScRiPt:alert(1)">y</a>')
    for (const a of el.querySelectorAll('a')) {
      expect(a.getAttribute('href')).toBeNull()
    }
  })

  it('strips iframes and embedded objects', () => {
    const el = render('<iframe src="https://evil.example"></iframe><object data="x"></object><p>ok</p>')
    expect(el.querySelector('iframe, object')).toBeNull()
    expect(el.textContent).toBe('ok')
  })

  it('keeps normal formatting, code blocks and images', () => {
    const html =
      '<p>Given <code>nums</code> and <strong>target</strong>, <em>return</em> indices.</p>' +
      '<ul><li>one</li></ul>' +
      '<pre><strong>Input:</strong> nums = [2,7]\n<strong>Output:</strong> [0,1]</pre>' +
      '<sup>9</sup><sub>2</sub>' +
      '<img alt="tree" src="https://assets.leetcode.com/uploads/tree.jpg" style="width: 300px;">' +
      '<a href="https://leetcode.com/problems/3sum/">3Sum</a>' +
      '<div class="example-block">ex</div>'
    const el = render(html)
    expect(el.querySelector('p code')?.textContent).toBe('nums')
    expect(el.querySelector('p strong')?.textContent).toBe('target')
    expect(el.querySelector('p em')).not.toBeNull()
    expect(el.querySelector('ul li')?.textContent).toBe('one')
    expect(el.querySelector('pre')?.textContent).toBe('Input: nums = [2,7]\nOutput: [0,1]')
    expect(el.querySelector('sup')?.textContent).toBe('9')
    expect(el.querySelector('sub')?.textContent).toBe('2')
    const img = el.querySelector('img')
    expect(img?.getAttribute('src')).toBe('https://assets.leetcode.com/uploads/tree.jpg')
    expect(img?.getAttribute('alt')).toBe('tree')
    expect(img?.getAttribute('style')).toContain('width')
    expect(el.querySelector('a')?.getAttribute('href')).toBe('https://leetcode.com/problems/3sum/')
    expect(el.querySelector('.example-block')).not.toBeNull()
  })

  it('keeps new-tab links but forces rel=noopener', () => {
    const a = render('<a href="https://example.com" target="_blank">x</a>').querySelector('a')
    expect(a?.getAttribute('target')).toBe('_blank')
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('keeps example headings and nbsp spacer paragraphs in the form the panel restyles', () => {
    const html = sanitizeProblemHtml('<p><strong class="example">Example 1:</strong></p><p>&nbsp;</p>')
    expect(html).toContain('<strong class="example">')
    expect(html).toMatch(/<p>\s*&nbsp;\s*<\/p>/)
  })
})
