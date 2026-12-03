import { describe, expect, it, vi } from 'vitest'
import { buildSandboxDocument, MAX_OUTPUT_LINES } from './sandbox-document'
import { SANDBOX_CHANNEL } from './protocol'

const ID = 'run-1'

function scriptOf(html: string) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  expect(scripts).toHaveLength(1)
  return scripts[0][1]
}

// A stand-in for a dedicated Worker: runs the blob's source with its own `self`, delivering
// messages asynchronously in both directions like the real thing.
function fakeWorkerClass({ failToLoad = false } = {}) {
  return class FakeWorker {
    onmessage: ((e: { data: unknown }) => void) | null = null
    onerror: ((e: { message: string; preventDefault(): void }) => void) | null = null
    private self: { onmessage: ((e: { data: unknown }) => void) | null; postMessage(data: unknown): void }

    constructor(blob: Blob) {
      this.self = {
        onmessage: null,
        postMessage: (data) => queueMicrotask(() => this.onmessage?.({ data })),
      }
      if (failToLoad) {
        queueMicrotask(() => this.onerror?.({ message: 'blocked', preventDefault() {} }))
        return
      }
      blob.text().then((source) => new Function('self', source)(this.self))
    }

    postMessage(data: unknown) {
      queueMicrotask(() => this.self.onmessage?.({ data }))
    }
  }
}

type Env = { Worker?: unknown }

// Runs the iframe's script the way the sandboxed document would and collects what it posts to the parent.
async function runSandbox(code: string, env: Env = {}) {
  const posted: Record<string, unknown>[] = []
  const parent = { postMessage: vi.fn((m: Record<string, unknown>, origin: string) => posted.push({ ...m, origin })) }
  const url = { createObjectURL: (blob: Blob) => blob }
  new Function('parent', 'Worker', 'URL', scriptOf(buildSandboxDocument(ID, code)))(parent, env.Worker, url)
  await vi.waitFor(() => expect(posted.some((m) => m.type === 'done' || m.type === 'error')).toBe(true))
  return posted
}

function lines(posted: Record<string, unknown>[]) {
  return posted.filter((m) => m.type === 'console').map((m) => [m.level, m.text])
}

describe.each([
  ['in a worker', { Worker: fakeWorkerClass() }],
  ['inline when the worker fails to load', { Worker: fakeWorkerClass({ failToLoad: true }) }],
  ['inline when workers are unavailable', {}],
])('the sandbox document running code %s', (_name, env: Env) => {
  it('posts console output and completion, tagged with the channel and run id', async () => {
    const posted = await runSandbox('console.log("a", 1); console.info("i"); console.warn("w", 2); console.error("e")', env)

    expect(lines(posted)).toEqual([
      ['log', 'a 1'],
      ['info', 'i'],
      ['warn', 'w 2'],
      ['error', 'e'],
    ])
    expect(posted.at(-1)).toEqual({ channel: SANDBOX_CHANNEL, id: ID, type: 'done', origin: '*' })
    expect(posted.every((m) => m.channel === SANDBOX_CHANNEL && m.id === ID)).toBe(true)
  })

  it('pretty-prints objects passed to console.log', async () => {
    const posted = await runSandbox('console.log({ a: [1] }, null)', env)
    expect(lines(posted)).toEqual([['log', '{\n  "a": [\n    1\n  ]\n} null']])
  })

  it('falls back to String for objects JSON cannot serialise', async () => {
    const posted = await runSandbox('const o = {}; o.self = o; console.log(o)', env)
    expect(lines(posted)).toEqual([['log', '[object Object]']])
  })

  it('reports thrown errors by message', async () => {
    const posted = await runSandbox('console.log("before"); missing()', env)
    expect(lines(posted)).toEqual([['log', 'before']])
    expect(posted.at(-1)).toMatchObject({ type: 'error', message: 'missing is not defined' })
  })

  it('reports syntax errors', async () => {
    const posted = await runSandbox('function (', env)
    expect(posted.at(-1)).toMatchObject({ type: 'error' })
    expect(typeof posted.at(-1)!.message).toBe('string')
  })

  it('reports thrown non-errors', async () => {
    const posted = await runSandbox('throw "nope"', env)
    expect(posted.at(-1)).toMatchObject({ type: 'error', message: 'nope' })
  })

  it('caps the output so a logging loop cannot flood the page', async () => {
    const posted = await runSandbox(`for (let i = 0; i < ${MAX_OUTPUT_LINES * 3}; i++) console.log(i)`, env)
    const out = lines(posted)
    expect(out).toHaveLength(MAX_OUTPUT_LINES + 1)
    expect(out.at(-1)).toEqual(['info', `… output truncated after ${MAX_OUTPUT_LINES} lines`])
    expect(posted.at(-1)).toMatchObject({ type: 'done' })
  })
})

describe('buildSandboxDocument', () => {
  it('blocks network access with a content security policy', () => {
    const html = buildSandboxDocument(ID, '')
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:">`,
    )
  })

  it('embeds code that looks like markup without breaking out of the script', async () => {
    const code = 'console.log("</script><script>alert(1)</script><!--")'
    const html = buildSandboxDocument(ID, code)
    scriptOf(html)

    const posted = await runSandbox(code)
    expect(lines(posted)).toEqual([['log', '</script><script>alert(1)</script><!--']])
  })
})
