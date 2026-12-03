import { parseSandboxMessage, type ConsoleLevel } from './protocol'
import { buildSandboxDocument } from './sandbox-document'

// Runs JavaScript from the editor in a throwaway sandboxed iframe (see sandbox-document.ts) and
// collects its console output. Each run gets a fresh iframe that is removed when the run ends, so
// runaway code is killed by discarding its iframe and can't affect the next run.

export const DEFAULT_TIMEOUT_MS = 5000

export type RunResult =
  | { status: 'success'; output: string[] }
  | { status: 'error'; output: string[]; error: string }
  | { status: 'timeout'; output: string[]; timeoutMs: number }
  | { status: 'cancelled'; output: string[] }

export interface SandboxFrame {
  /** The frame's window, which messages from the sandbox come from. */
  readonly window: unknown
  destroy(): void
}

/** Where the runner creates frames and listens for their messages; the DOM by default. */
export interface RunnerHost {
  createFrame(srcdoc: string): SandboxFrame
  /** Subscribes to messages posted to the page; returns an unsubscribe function. */
  listen(listener: (event: Pick<MessageEvent, 'source' | 'data'>) => void): () => void
}

export interface RunOptions {
  timeoutMs?: number
  /** Aborting cancels the run and discards its frame. */
  signal?: AbortSignal
  host?: RunnerHost
  createId?: () => string
}

const PREFIX: Record<ConsoleLevel, string> = { log: '', info: '', warn: '⚠ ', error: '✖ ' }

const domHost: RunnerHost = {
  createFrame(srcdoc) {
    const iframe = document.createElement('iframe')
    // allow-scripts without allow-same-origin gives the frame an opaque origin.
    iframe.setAttribute('sandbox', 'allow-scripts')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.tabIndex = -1
    iframe.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden'
    iframe.srcdoc = srcdoc
    document.body.appendChild(iframe)
    return {
      get window() {
        return iframe.contentWindow
      },
      destroy() {
        iframe.remove()
      },
    }
  },
  listen(listener) {
    window.addEventListener('message', listener)
    return () => window.removeEventListener('message', listener)
  },
}

function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function runJavaScript(
  code: string,
  { timeoutMs = DEFAULT_TIMEOUT_MS, signal, host = domHost, createId = randomId }: RunOptions = {},
): Promise<RunResult> {
  if (signal?.aborted) return Promise.resolve({ status: 'cancelled', output: [] })

  return new Promise((resolve) => {
    const id = createId()
    const output: string[] = []

    const finish = (result: RunResult) => {
      clearTimeout(timer)
      unlisten()
      signal?.removeEventListener('abort', onAbort)
      frame.destroy()
      resolve(result)
    }
    const onAbort = () => finish({ status: 'cancelled', output })

    const frame = host.createFrame(buildSandboxDocument(id, code))
    // The frame's origin is opaque ("null"), so messages are matched by their source window and
    // the run's id rather than by origin.
    const unlisten = host.listen((event) => {
      if (event.source === null || event.source !== frame.window) return
      const message = parseSandboxMessage(event.data, id)
      if (!message) return
      if (message.type === 'console') output.push(PREFIX[message.level] + message.text)
      else if (message.type === 'done') finish({ status: 'success', output })
      else finish({ status: 'error', output, error: message.message })
    })
    const timer = setTimeout(() => finish({ status: 'timeout', output, timeoutMs }), timeoutMs)
    signal?.addEventListener('abort', onAbort)
  })
}
