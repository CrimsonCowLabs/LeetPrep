import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SANDBOX_CHANNEL } from './protocol'
import { runJavaScript, type RunnerHost, type SandboxFrame } from './runner'

type Listener = Parameters<RunnerHost['listen']>[0]

// Stands in for the DOM: frames are plain objects and messages are delivered by hand.
function fakeHost() {
  const listeners = new Set<Listener>()
  const frames: (SandboxFrame & { srcdoc: string; destroyed: boolean })[] = []
  const host: RunnerHost = {
    createFrame(srcdoc) {
      const frame = {
        window: {} as Window,
        srcdoc,
        destroyed: false,
        destroy() {
          this.destroyed = true
        },
      }
      frames.push(frame)
      return frame
    },
    listen(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return {
    host,
    frames,
    listenerCount: () => listeners.size,
    emit(source: unknown, data: unknown) {
      for (const l of [...listeners]) l({ source, data } as MessageEvent)
    },
  }
}

let ids = 0
const createId = () => `run-${++ids}`
const msg = (id: string, body: object) => ({ channel: SANDBOX_CHANNEL, id, ...body })

beforeEach(() => {
  ids = 0
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('runJavaScript', () => {
  it('runs the code in a sandboxed frame built for this run', () => {
    const { host, frames } = fakeHost()
    runJavaScript('console.log(1)', { host, createId })

    expect(frames).toHaveLength(1)
    expect(frames[0].srcdoc).toContain('"run-1"')
    expect(frames[0].srcdoc).toContain('console.log(1)')
  })

  it('collects console output and resolves when the code finishes', async () => {
    const { host, frames, emit } = fakeHost()
    const run = runJavaScript('', { host, createId })
    const source = frames[0].window

    emit(source, msg('run-1', { type: 'console', level: 'log', text: 'hello' }))
    emit(source, msg('run-1', { type: 'console', level: 'info', text: 'note' }))
    emit(source, msg('run-1', { type: 'console', level: 'warn', text: 'careful' }))
    emit(source, msg('run-1', { type: 'console', level: 'error', text: 'bad' }))
    emit(source, msg('run-1', { type: 'done' }))

    await expect(run).resolves.toEqual({ status: 'success', output: ['hello', 'note', '⚠ careful', '✖ bad'] })
  })

  it('reports a runtime error with the output so far', async () => {
    const { host, frames, emit } = fakeHost()
    const run = runJavaScript('', { host, createId })

    emit(frames[0].window, msg('run-1', { type: 'console', level: 'log', text: 'before' }))
    emit(frames[0].window, msg('run-1', { type: 'error', message: 'x is not defined' }))

    await expect(run).resolves.toEqual({ status: 'error', output: ['before'], error: 'x is not defined' })
  })

  it('ignores messages that are not from this run’s frame or are malformed', async () => {
    const { host, frames, emit } = fakeHost()
    const run = runJavaScript('', { host, createId })
    const source = frames[0].window

    emit({}, msg('run-1', { type: 'done' })) // another window
    emit(null, msg('run-1', { type: 'done' }))
    emit(source, msg('run-2', { type: 'done' })) // stale id
    emit(source, { channel: 'other', id: 'run-1', type: 'done' })
    emit(source, 'done')
    emit(source, null)
    emit(source, msg('run-1', { type: 'console', level: 'log', text: 42 }))
    emit(source, msg('run-1', { type: 'console', level: 'shout', text: 'x' }))
    emit(source, msg('run-1', { type: 'error', message: {} }))
    emit(source, msg('run-1', { type: 'explode' }))

    let settled = false
    run.then(() => (settled = true))
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(false)

    emit(source, msg('run-1', { type: 'done' }))
    await expect(run).resolves.toEqual({ status: 'success', output: [] })
  })

  it('discards the frame and stops listening once the run finishes', async () => {
    const { host, frames, emit, listenerCount } = fakeHost()
    const run = runJavaScript('', { host, createId })
    emit(frames[0].window, msg('run-1', { type: 'done' }))
    await run

    expect(frames[0].destroyed).toBe(true)
    expect(listenerCount()).toBe(0)
  })

  it('kills runaway code after the timeout and keeps its output', async () => {
    const { host, frames, emit, listenerCount } = fakeHost()
    const run = runJavaScript('while (true) {}', { host, createId, timeoutMs: 1000 })
    emit(frames[0].window, msg('run-1', { type: 'console', level: 'log', text: 'started' }))

    await vi.advanceTimersByTimeAsync(999)
    expect(frames[0].destroyed).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    await expect(run).resolves.toEqual({ status: 'timeout', output: ['started'], timeoutMs: 1000 })
    expect(frames[0].destroyed).toBe(true)
    expect(listenerCount()).toBe(0)
  })

  it('does not time out a run that already finished', async () => {
    const { host, frames, emit } = fakeHost()
    const run = runJavaScript('', { host, createId, timeoutMs: 1000 })
    emit(frames[0].window, msg('run-1', { type: 'done' }))
    await vi.advanceTimersByTimeAsync(5000)

    await expect(run).resolves.toEqual({ status: 'success', output: [] })
  })

  it('runs again in a fresh frame after a run timed out', async () => {
    const { host, frames, emit } = fakeHost()
    const stuck = runJavaScript('while (true) {}', { host, createId, timeoutMs: 1000 })
    await vi.advanceTimersByTimeAsync(1000)
    await expect(stuck).resolves.toMatchObject({ status: 'timeout' })

    const next = runJavaScript('console.log(2)', { host, createId, timeoutMs: 1000 })
    expect(frames).toHaveLength(2)
    expect(frames[1].window).not.toBe(frames[0].window)

    // A late message from the discarded frame doesn't leak into the new run.
    emit(frames[0].window, msg('run-1', { type: 'console', level: 'log', text: 'zombie' }))
    emit(frames[1].window, msg('run-2', { type: 'console', level: 'log', text: '2' }))
    emit(frames[1].window, msg('run-2', { type: 'done' }))

    await expect(next).resolves.toEqual({ status: 'success', output: ['2'] })
  })

  it('cancels a run when its signal aborts', async () => {
    const { host, frames, listenerCount } = fakeHost()
    const controller = new AbortController()
    const run = runJavaScript('while (true) {}', { host, createId, signal: controller.signal })

    controller.abort()
    await expect(run).resolves.toEqual({ status: 'cancelled', output: [] })
    expect(frames[0].destroyed).toBe(true)
    expect(listenerCount()).toBe(0)
  })

  it('does not start a run whose signal already aborted', async () => {
    const { host, frames } = fakeHost()
    const controller = new AbortController()
    controller.abort()

    await expect(runJavaScript('', { host, createId, signal: controller.signal })).resolves.toEqual({
      status: 'cancelled',
      output: [],
    })
    expect(frames).toHaveLength(0)
  })

  it('rejects without leaving a listener behind when the frame cannot be created', async () => {
    const { host, listenerCount } = fakeHost()
    host.createFrame = () => {
      throw new Error('no document')
    }

    await expect(runJavaScript('', { host, createId })).rejects.toThrow('no document')
    expect(listenerCount()).toBe(0)
  })

  it('uses an unguessable id for each run by default', () => {
    const { host, frames } = fakeHost()
    runJavaScript('', { host })
    runJavaScript('', { host })

    const id = (srcdoc: string) => srcdoc.match(/var ID = "([^"]+)"/)![1]
    expect(id(frames[0].srcdoc)).toMatch(/^[0-9a-f]{32}$/)
    expect(id(frames[0].srcdoc)).not.toBe(id(frames[1].srcdoc))
  })
})
