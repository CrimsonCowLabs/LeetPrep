import { transform } from 'sucrase'

// Turns TypeScript from the editor into JavaScript the sandbox can run. Types are stripped, not
// checked, so a type error never blocks a run. Sucrase keeps every statement on its original line,
// so line numbers in runtime errors still match the editor.

export type TranspileResult = { ok: true; code: string } | { ok: false; error: string }

// Sucrase drops non-`declare` namespaces without emitting any code, so using one would fail later
// with a confusing ReferenceError. Catch them up front instead (a line-start heuristic).
const NAMESPACE = /^[ \t]*(?:export[ \t]+)?(?:namespace|module)[ \t]+[A-Za-z_$][\w$.]*[ \t]*\{/m

export function transpileTypeScript(source: string): TranspileResult {
  const namespace = NAMESPACE.exec(source)
  if (namespace) {
    const line = source.slice(0, namespace.index).split('\n').length
    return { ok: false, error: `TypeScript namespaces are not supported here (line ${line}); use an object or a class instead.` }
  }
  try {
    const { code } = transform(source, { transforms: ['typescript'], disableESTransforms: true })
    return { ok: true, code }
  } catch (err) {
    return { ok: false, error: describeError(err) }
  }
}

// Sucrase messages end in "(line:column)"; spell that out for the output panel.
function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err)
  const message = err.message.replace(/\s*\((\d+):(\d+)\)$/, ' (line $1, column $2)')
  return `${err.name}: ${message}`
}
