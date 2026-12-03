import DOMPurify from 'dompurify'

// Sanitises LeetCode's problem HTML with DOMPurify before it goes into
// dangerouslySetInnerHTML: drops scripts, event handlers, javascript: URLs,
// frames, etc.; keeps formatting, code blocks and images. Links that open in a
// new tab keep doing so, with rel="noopener noreferrer" forced on them.
//
// DOMPurify needs a DOM. The problem panel only gets content from a fetch in
// useEffect, so this runs in the browser. If it is ever called where no DOM
// exists (server render), it fails closed and returns an empty string rather
// than throwing or passing the HTML through unsanitised.
if (DOMPurify.isSupported) {
  DOMPurify.addHook('afterSanitizeAttributes', node => {
    if (node.tagName === 'A' && node.hasAttribute('target')) {
      node.setAttribute('rel', 'noopener noreferrer')
    }
  })
}

export function sanitizeProblemHtml(html: string): string {
  if (!DOMPurify.isSupported) return ''
  return DOMPurify.sanitize(html, { ADD_ATTR: ['target'] })
}
