import { NextResponse } from 'next/server'
import { authenticateRequest } from '@/lib/auth/request-user'
import {
  COMPILE_TIMEOUT_MS,
  PISTON_REQUEST_TIMEOUT_MS,
  RUN_TIMEOUT_MS,
  type RunError,
  type RunErrorCode,
  type RunResult,
} from '@/lib/code-runner'
import { PISTON_LANGUAGES } from '@/lib/languages'
import { MAX_CODE_LENGTH } from '@/lib/storage'

// Reads mode, PISTON_URL and auth per request.
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store' }

/** How every "the runner can't be used" message ends. */
const ONLY_JS_RUNS =
  'so only JavaScript and TypeScript can run. Self-hosting with Docker? Start it with ' +
  '`docker compose --profile runner up -d`.'

const errorResponse = (status: number, error: string, code?: RunErrorCode) =>
  NextResponse.json<RunError>(code ? { error, code } : { error }, { status, headers: NO_STORE })

/** One stage (compile or run) of a Piston execute response. */
interface PistonStage {
  stdout?: string
  stderr?: string
  code?: number | null
  signal?: string | null
  status?: string | null
}

const isStage = (value: unknown): value is PistonStage => typeof value === 'object' && value !== null

/**
 * Whether a failed `fetch` failed because the URL's host name doesn't resolve (as
 * opposed to resolving to something that doesn't answer). Node's fetch throws a
 * `TypeError` whose `cause` is the system error. EAI_AGAIN counts too: Docker's DNS
 * can answer that for an unknown name when the host's own resolvers are unreachable.
 */
function isUnresolvedHost(error: unknown): boolean {
  const code = (error as { cause?: { code?: unknown } } | null)?.cause?.code
  return code === 'ENOTFOUND' || code === 'EAI_AGAIN'
}

function toResult(stage: RunResult['stage'], s: PistonStage): RunResult {
  return {
    stage,
    stdout: s.stdout ?? '',
    stderr: s.stderr ?? '',
    exitCode: typeof s.code === 'number' ? s.code : null,
    signal: s.signal ?? null,
    // Piston's isolate marks a wall/CPU time-limit kill with status "TO".
    timedOut: s.status === 'TO',
  }
}

/**
 * Body `{ language, code }` runs `code` on the Piston server at `PISTON_URL` and
 * responds with a `RunResult`. JavaScript/TypeScript never come here: they run in
 * the browser sandbox.
 *
 * Local mode: open (the app itself is only reachable by its owner). Vercel mode:
 * needs a verified Firebase ID token, like the storage routes, so it isn't an open
 * proxy to the Piston server. Either way, without `PISTON_URL` it answers 503
 * `runner_not_configured` (checked first: there is nothing to protect then).
 *
 * `PISTON_OPTIONAL=1` says the runner may not be deployed at all: if `PISTON_URL`'s
 * host name doesn't resolve, that is also `runner_not_configured` rather than
 * `runner_unavailable`. docker-compose.yml sets it, because it always sets
 * `PISTON_URL` but the `piston` service only exists with the `runner` profile.
 */
export async function POST(request: Request) {
  const pistonUrl = process.env.PISTON_URL?.trim()
  if (!pistonUrl) {
    return errorResponse(
      503,
      `The code runner is not configured on this server (no PISTON_URL), ${ONLY_JS_RUNS}`,
      'runner_not_configured',
    )
  }
  const pistonOptional = process.env.PISTON_OPTIONAL?.trim() === '1'

  const user = await authenticateRequest(request)
  if ('error' in user) return errorResponse(user.status, user.error)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse(400, 'Body must be JSON.')
  }
  const { language, code } = (body ?? {}) as { language?: unknown; code?: unknown }
  if (typeof language !== 'string' || !Object.hasOwn(PISTON_LANGUAGES, language) || typeof code !== 'string') {
    return errorResponse(
      400,
      `Expected { language: one of ${Object.keys(PISTON_LANGUAGES).join(', ')}, code: string }.`,
    )
  }
  if (code.length > MAX_CODE_LENGTH) {
    return errorResponse(413, `Code must be at most ${MAX_CODE_LENGTH} characters.`)
  }

  // Covers the whole exchange with Piston, body included.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PISTON_REQUEST_TIMEOUT_MS)
  let upstream: Response
  let result: unknown
  try {
    upstream = await fetch(pistonUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: PISTON_LANGUAGES[language],
        // Whichever version of the language is installed on the Piston server.
        version: '*',
        files: [{ content: code }],
        run_timeout: RUN_TIMEOUT_MS,
        compile_timeout: COMPILE_TIMEOUT_MS,
      }),
      signal: controller.signal,
      cache: 'no-store',
    })
    try {
      result = await upstream.json()
    } catch (error) {
      if (controller.signal.aborted) throw error
      result = undefined
    }
  } catch (error) {
    if (controller.signal.aborted) {
      return errorResponse(
        504,
        `The code runner did not answer within ${PISTON_REQUEST_TIMEOUT_MS / 1000} seconds.`,
        'runner_timeout',
      )
    }
    if (pistonOptional && isUnresolvedHost(error)) {
      const host = new URL(pistonUrl).hostname
      console.warn(`Code runner not configured: ${host} (from PISTON_URL) does not resolve and PISTON_OPTIONAL=1`)
      return errorResponse(
        503,
        `The code runner is not configured: its host (${host}) could not be resolved, ${ONLY_JS_RUNS}`,
        'runner_not_configured',
      )
    }
    console.error(`Could not reach the code runner at ${pistonUrl}`, error)
    return errorResponse(
      503,
      `The code runner is not reachable (not running, or not configured), ${ONLY_JS_RUNS}`,
      'runner_unavailable',
    )
  } finally {
    clearTimeout(timer)
  }
  if (!upstream.ok) {
    const message = (result as { message?: unknown } | undefined)?.message
    return errorResponse(
      502,
      `The code runner rejected the job (HTTP ${upstream.status})` + (typeof message === 'string' ? `: ${message}` : '.'),
      'runner_error',
    )
  }

  const { compile, run } = (result ?? {}) as { compile?: unknown; run?: unknown }
  if (!isStage(run)) return errorResponse(502, 'The code runner sent an unexpected response.', 'runner_error')

  const compileFailed = isStage(compile) && (compile.code !== 0 || compile.status === 'TO')
  return NextResponse.json<RunResult>(compileFailed ? toResult('compile', compile) : toResult('run', run), {
    headers: NO_STORE,
  })
}
