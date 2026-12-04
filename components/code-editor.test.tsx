// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/components/auth-provider', () => ({ useAuth: () => ({ user: null }) }))

// Monaco doesn't run in jsdom: stand in a stub whose props the test drives.
type EditorProps = { language: string; value: string; onChange: (value: string | undefined) => void }
let editor: EditorProps
vi.mock('next/dynamic', () => ({
  default: () =>
    function StubEditor(props: EditorProps) {
      editor = props
      return null
    },
}))

// The sandbox needs a real browser; the runner itself is tested in lib/js-runner.
const runJavaScript = vi.fn()
vi.mock('@/lib/js-runner/runner', () => ({ runJavaScript: (...args: unknown[]) => runJavaScript(...args) }))

import { ModeProvider } from '@/components/mode-provider'
import { stubCodeServer } from '@/test/stub-code-server'
import { CodeEditor } from './code-editor'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const AUTOSAVE_MS = 1500
const JS_TEMPLATE = 'function solution() {\n  // Write your code here\n  return null;\n}\n\nconsole.log(solution());'

let container: HTMLDivElement
let root: Root

async function renderEditor(questionTitle: string) {
  await act(async () => {
    root.render(
      <ModeProvider>
        <CodeEditor questionTitle={questionTitle} />
      </ModeProvider>,
    )
  })
}

async function type(value: string) {
  await act(async () => editor.onChange(value))
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  localStorage.clear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('CodeEditor in local mode', () => {
  it('restores the saved code and language from the server', async () => {
    stubCodeServer('local', { 'Two Sum': { language: 'python', code: 'print(1)' } })
    await renderEditor('Two Sum')

    expect(editor.language).toBe('python')
    expect(editor.value).toBe('print(1)')
  })

  it('debounces typing into one save of the latest code', async () => {
    const { server, puts } = stubCodeServer('local', { 'Two Sum': { language: 'python', code: '' } })
    await renderEditor('Two Sum')

    await type('p')
    await wait(500)
    await type('pr')
    await wait(500)
    await type('print(1)')
    await wait(AUTOSAVE_MS - 1)
    expect(puts()).toHaveLength(0)

    await wait(1)
    expect(puts()).toHaveLength(1)
    expect(server['Two Sum']).toEqual({ language: 'python', code: 'print(1)' })
  })

  it('persists resetting the code to the template', async () => {
    const { server } = stubCodeServer('local', { 'Two Sum': { language: 'javascript', code: 'my attempt' } })
    await renderEditor('Two Sum')

    const reset = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('Reset'))!
    await act(async () => reset.click())
    expect(server['Two Sum']).toEqual({ language: 'javascript', code: JS_TEMPLATE })
  })

  it('saves edits still inside the debounce when switching question', async () => {
    const { server } = stubCodeServer('local', { 'Two Sum': { language: 'python', code: '' } })
    await renderEditor('Two Sum')

    await type('print(1)')
    await renderEditor('LRU Cache')
    expect(server['Two Sum']).toEqual({ language: 'python', code: 'print(1)' })
  })

  it('saves edits still inside the debounce when the editor closes', async () => {
    const { server } = stubCodeServer('local', { 'Two Sum': { language: 'python', code: '' } })
    await renderEditor('Two Sum')

    await type('print(1)')
    await act(async () => root.render(<ModeProvider>{null}</ModeProvider>))
    expect(server['Two Sum']).toEqual({ language: 'python', code: 'print(1)' })
  })
})

describe('CodeEditor in vercel mode', () => {
  it('autosaves to localStorage after the debounce, as before', async () => {
    const { fetchMock } = stubCodeServer('vercel')
    await renderEditor('Two Sum')

    await type('console.log(1)')
    await wait(AUTOSAVE_MS)
    expect(JSON.parse(localStorage.getItem('saved-code-v1')!)).toEqual({
      'Two Sum': { language: 'javascript', code: 'console.log(1)' },
    })
    expect(fetchMock).not.toHaveBeenCalledWith('/api/code', expect.anything())
  })

  it('marks an untouched template it autosaves as a template', async () => {
    stubCodeServer('vercel')
    await renderEditor('Two Sum')

    await wait(AUTOSAVE_MS)
    expect(JSON.parse(localStorage.getItem('saved-code-v1')!)).toEqual({
      'Two Sum': { language: 'javascript', code: JS_TEMPLATE, template: true },
    })
  })
})

describe('CodeEditor running code', () => {
  async function run(result: object) {
    stubCodeServer('vercel')
    runJavaScript.mockResolvedValue(result)
    await renderEditor('Two Sum')
    await type('console.log(1)')
    const runButton = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('Run'))!
    await act(async () => runButton.click())
    return container.querySelector('pre')?.textContent
  }

  it('runs the editor code in the sandbox runner and shows its output', async () => {
    expect(await run({ status: 'success', output: ['1', '⚠ careful'] })).toBe('1\n⚠ careful')
    expect(runJavaScript).toHaveBeenCalledWith('console.log(1)', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(container.textContent).toContain('Executed')
  })

  it('says when there was no output', async () => {
    expect(await run({ status: 'success', output: [] })).toBe('(no output)')
  })

  it('shows a runtime error after the output so far', async () => {
    expect(await run({ status: 'error', output: ['before'], error: 'x is not defined' })).toBe('before\nx is not defined')
    expect(container.textContent).toContain('Error')
  })

  it('reports a run that was stopped by the timeout', async () => {
    expect(await run({ status: 'timeout', output: [], timeoutMs: 5000 })).toBe(
      'Execution timed out after 5 seconds and was stopped. Check for an infinite loop.',
    )
    expect(container.textContent).toContain('Error')
  })

  it('reports a sandbox that could not start instead of spinning forever', async () => {
    stubCodeServer('vercel')
    runJavaScript.mockRejectedValue(new Error('no document'))
    await renderEditor('Two Sum')
    const runButton = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('Run'))!
    await act(async () => runButton.click())

    expect(container.querySelector('pre')?.textContent).toBe('Could not start the sandbox: no document')
    expect(runButton.disabled).toBe(false)
  })

  async function runTypeScript(code: string) {
    stubCodeServer('local', { 'Two Sum': { language: 'typescript', code: '' } })
    runJavaScript.mockResolvedValue({ status: 'success', output: ['1'] })
    await renderEditor('Two Sum')
    await type(code)
    const runButton = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('Run'))!
    await act(async () => runButton.click())
    await vi.waitFor(() => expect(container.querySelector('pre')?.textContent).toBeTruthy())
    return container.querySelector('pre')?.textContent
  }

  it('transpiles TypeScript to JavaScript before running it in the sandbox', async () => {
    expect(await runTypeScript('const n: number = 1\nconsole.log(n)')).toBe('1')
    expect(editor.language).toBe('typescript')
    expect(runJavaScript).toHaveBeenCalledWith('const n = 1\nconsole.log(n)', expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(container.textContent).toContain('Executed')
  })

  it('reports a TypeScript syntax error without running the code', async () => {
    expect(await runTypeScript('const n: number = ;')).toBe('SyntaxError: Unexpected token (line 1, column 19)')
    expect(runJavaScript).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Error')
  })

  it('cancels a run in progress when switching question', async () => {
    stubCodeServer('vercel')
    let signal: AbortSignal | undefined
    runJavaScript.mockImplementation((_code: string, options: { signal: AbortSignal }) => {
      signal = options.signal
      return new Promise(() => {})
    })
    await renderEditor('Two Sum')
    const runButton = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('Run'))!
    await act(async () => runButton.click())
    expect(signal?.aborted).toBe(false)

    await renderEditor('LRU Cache')
    expect(signal?.aborted).toBe(true)
  })
})
