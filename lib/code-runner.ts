/**
 * Running code that the browser sandbox can't (anything but JavaScript/TypeScript):
 * the browser posts it to `POST /api/run`, which forwards it to a Piston server at
 * the server-only `PISTON_URL`. Shared by the route and the editor.
 */

/** Editor language id → Piston language name, for every language `/api/run` accepts. */
export const PISTON_LANGUAGES: Readonly<Record<string, string>> = {
  python: 'python',
  java: 'java',
  cpp: 'c++',
  go: 'go',
  rust: 'rust',
  ruby: 'ruby',
}

/** Wall-time limit Piston enforces on the run stage (Piston's default maximum). */
export const RUN_TIMEOUT_MS = 3_000
/** Wall-time limit Piston enforces on the compile stage (Piston's default maximum). */
export const COMPILE_TIMEOUT_MS = 10_000
/** How long the server waits for Piston to answer before giving up: both stages plus slack. */
export const PISTON_REQUEST_TIMEOUT_MS = RUN_TIMEOUT_MS + COMPILE_TIMEOUT_MS + 5_000

/** What `/api/run` answers with when the code ran (whatever its exit code). */
export interface RunResult {
  /** `compile` when compilation failed and the program never ran. */
  stage: 'compile' | 'run'
  stdout: string
  stderr: string
  exitCode: number | null
  signal: string | null
  /** Piston stopped the program for exceeding its time limit. */
  timedOut: boolean
}

/** Why `/api/run` couldn't run the code. */
export type RunErrorCode = 'runner_not_configured' | 'runner_unavailable' | 'runner_timeout' | 'runner_error'

/** `/api/run`'s error body. `code` is set for runner problems, absent for bad requests and auth. */
export interface RunError {
  error: string
  code?: RunErrorCode
}

/** The output panel's text for a finished run, and whether it counts as a success. */
export function describeRunResult(result: RunResult): { output: string; ok: boolean } {
  const parts = [result.stdout, result.stderr].map(text => text.replace(/\n$/, '')).filter(Boolean)
  if (result.stage === 'compile') {
    parts.unshift('Compilation failed:')
    if (result.timedOut) parts.push(`Compilation timed out after ${COMPILE_TIMEOUT_MS / 1000} seconds.`)
    return { output: parts.join('\n'), ok: false }
  }
  if (result.timedOut) {
    parts.push(`Execution timed out after ${RUN_TIMEOUT_MS / 1000} seconds and was stopped. Check for an infinite loop.`)
  } else if (result.signal) {
    parts.push(`Stopped by ${result.signal}.`)
  } else if (result.exitCode !== null && result.exitCode !== 0) {
    parts.push(`Exited with code ${result.exitCode}.`)
  }
  const ok = !result.timedOut && !result.signal && result.exitCode === 0
  return { output: parts.length ? parts.join('\n') : '(no output)', ok }
}
