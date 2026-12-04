import { transform } from 'sucrase'

// Turns TypeScript from the editor into JavaScript the sandbox can run. Types are stripped, not
// checked, so a type error never blocks a run. Sucrase keeps every statement on its original line,
// so line numbers in runtime errors still match the editor.

export type TranspileResult = { ok: true; code: string } | { ok: false; error: string }

export function transpileTypeScript(source: string): TranspileResult {
  try {
    const { code } = transform(source, { transforms: ['typescript'], disableESTransforms: true })
    return { ok: true, code }
  } catch (err) {
    return { ok: false, error: describeError(err) }
  }
}

// Sucrase messages end in "(line:column)"; spell that out for the output panel.
function describeError(err: unknown): string {
  if (!(err instanceof Error)) return `SyntaxError: ${String(err)}`
  const message = err.message.replace(/\s*\((\d+):(\d+)\)$/, ' (line $1, column $2)')
  return `${err.name === 'Error' ? 'SyntaxError' : err.name}: ${message}`
}
