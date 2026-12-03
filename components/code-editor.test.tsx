// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseConfigured: false }))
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
})
