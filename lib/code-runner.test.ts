import { describe, expect, it } from 'vitest'
import { describeRunResult, RUN_TIMEOUT_MS, type RunResult } from './code-runner'

const ran = (overrides: Partial<RunResult>): RunResult => ({
  stage: 'run',
  stdout: '',
  stderr: '',
  exitCode: 0,
  signal: null,
  timedOut: false,
  ...overrides,
})

describe('describeRunResult', () => {
  it('shows stdout then stderr for a successful run', () => {
    expect(describeRunResult(ran({ stdout: '1\n2\n', stderr: 'warning\n' }))).toEqual({
      output: '1\n2\nwarning',
      ok: true,
    })
  })

  it('says when a successful run printed nothing', () => {
    expect(describeRunResult(ran({}))).toEqual({ output: '(no output)', ok: true })
  })

  it('shows stderr and the exit code of a failed run', () => {
    expect(describeRunResult(ran({ stderr: 'NameError: x\n', exitCode: 1 }))).toEqual({
      output: 'NameError: x\nExited with code 1.',
      ok: false,
    })
  })

  it('explains a time-limit kill', () => {
    const { output, ok } = describeRunResult(ran({ stdout: 'partial\n', exitCode: null, signal: 'SIGKILL', timedOut: true }))
    expect(ok).toBe(false)
    expect(output).toBe(
      `partial\nExecution timed out after ${RUN_TIMEOUT_MS / 1000} seconds and was stopped. Check for an infinite loop.`,
    )
  })

  it('names any other signal', () => {
    expect(describeRunResult(ran({ exitCode: null, signal: 'SIGSEGV' }))).toEqual({ output: 'Stopped by SIGSEGV.', ok: false })
  })

  it('labels compiler errors', () => {
    expect(describeRunResult(ran({ stage: 'compile', stderr: 'error: expected ;\n', exitCode: 1 }))).toEqual({
      output: 'Compilation failed:\nerror: expected ;',
      ok: false,
    })
  })
})
