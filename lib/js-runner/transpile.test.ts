import { describe, expect, it } from 'vitest'
import { getStarterCode } from '@/lib/starter-code'
import { transpileTypeScript } from './transpile'

// Runs transpiled code the way the sandbox does (as a function body with an injected console)
// and returns what it logged.
function run(js: string): string[] {
  const logged: string[] = []
  const console = { log: (...args: unknown[]) => logged.push(args.map(String).join(' ')) }
  new Function('console', js)(console)
  return logged
}

function transpiled(source: string): string {
  const result = transpileTypeScript(source)
  if (!result.ok) throw new Error(`expected transpile to succeed, got: ${result.error}`)
  return result.code
}

describe('transpileTypeScript', () => {
  it('runs the editor starter template', () => {
    const template = `function solution(): any {\n  // Write your code here\n  return null;\n}\n\nconsole.log(solution());`
    expect(run(transpiled(template))).toEqual(['null'])
  })

  it('strips type annotations, interfaces, generics and type assertions', () => {
    const source = `
interface Point<T> { x: T; y: T }
type Pair = [number, string]
function first<T>(items: T[]): T | undefined { return items[0] }
const p: Point<number> = { x: 1, y: 2 }
const pair: Pair = [3, 'three']
const n = (first([p.x, p.y]) as number)!
console.log(n, pair[1], <string>'cast')
`
    expect(run(transpiled(source))).toEqual(['1 three cast'])
  })

  it('compiles enums to working objects', () => {
    const source = `
enum Color { Red, Green, Blue = 10 }
enum Dir { Up = 'UP' }
console.log(Color.Green, Color[0], Color.Blue, Dir.Up)
`
    expect(run(transpiled(source))).toEqual(['1 Red 10 UP'])
  })

  it('compiles constructor parameter properties', () => {
    const source = `
class Box { constructor(private readonly value: number) {} get(): number { return this.value } }
console.log(new Box(7).get())
`
    expect(run(transpiled(source))).toEqual(['7'])
  })

  it('does not type-check: type errors still run', () => {
    expect(run(transpiled(`const n: number = 'not a number' as any as string\nconsole.log(n)`))).toEqual(['not a number'])
  })

  it('keeps line numbers so runtime errors point at the right line', () => {
    const source = `interface A { a: number }\n\nconst x: number = 1\nthrow new Error('line 4')`
    expect(transpiled(source).split('\n')[3]).toContain("throw new Error('line 4')")
  })

  it('passes plain JavaScript through unchanged in behaviour', () => {
    const source = `const xs = [1, 2, 3].map(x => x * 2)\nconsole.log(xs.join(','))`
    expect(run(transpiled(source))).toEqual(['2,4,6'])
  })

  it('reports a syntax error with its line and column', () => {
    const result = transpileTypeScript(`const ok = 1\nconst x: number = ;`)
    expect(result).toEqual({ ok: false, error: 'SyntaxError: Unexpected token (line 2, column 19)' })
  })

  it('reports a syntax error for an unclosed parameter list', () => {
    const result = transpileTypeScript(`function f(x: number {\n}`)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/^SyntaxError: .*line 1/)
  })

  it.each(['maximum-depth-of-binary-tree', 'reverse-linked-list', 'same-tree'])(
    'transpiles the generated TypeScript starter for %s into runnable code',
    (slug) => {
      expect(() => run(transpiled(getStarterCode(slug, 'typescript')))).not.toThrow()
    },
  )

  it('reports namespaces as unsupported instead of silently dropping them', () => {
    const result = transpileTypeScript(`const a = 1\nexport namespace Util {\n  export const two = 2\n}\nconsole.log(Util.two)`)
    expect(result).toEqual({
      ok: false,
      error: 'TypeScript namespaces are not supported here (line 2); use an object or a class instead.',
    })
  })

  it('still allows declare namespace, which has no runtime code', () => {
    expect(run(transpiled(`declare namespace Env { const debug: boolean }\nconsole.log('ok')`))).toEqual(['ok'])
  })
})
