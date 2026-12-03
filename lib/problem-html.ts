import DOMPurify from 'dompurify'

// Prepares LeetCode's problem HTML for dangerouslySetInnerHTML: applies the
// panel's presentational tweaks, then sanitises with DOMPurify (drops scripts,
// event handlers, javascript: URLs, frames, etc.; keeps formatting, code
// blocks and images).
//
// DOMPurify needs a DOM. The problem panel only gets content from a fetch in
// useEffect, so this runs in the browser. If it is ever called where no DOM
// exists (server render), it fails closed and returns an empty string rather
// than passing the HTML through unsanitised.
export function sanitizeProblemHtml(html: string): string {
  if (!DOMPurify.isSupported) return ''

  const styled = html
    .replace(/<strong class="example">/g, '<strong class="example text-xs uppercase tracking-wider text-muted-foreground font-bold">')
    .replace(/<p>\s*&nbsp;\s*<\/p>/g, '')

  return DOMPurify.sanitize(styled)
}
