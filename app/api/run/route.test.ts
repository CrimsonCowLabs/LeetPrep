import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_CODE_LENGTH } from '@/lib/storage'
import { setUpVercelMode } from '@/test/vercel-mode'
import { COMPILE_TIMEOUT_MS, RUN_TIMEOUT_MS } from '@/lib/code-runner'
import { LANGUAGES } from '@/lib/languages'
import { POST } from './route'

vi.mock('@/lib/auth/firebase-token', async (importOriginal) =>
  (await import('@/test/vercel-mode')).withTestKeySet(await importOriginal()),
)
vi.mock('@/lib/storage/supabase', async (importOriginal) =>
  (await import('@/test/vercel-mode')).withFakeSupabase(await importOriginal()),
)

const PISTON_URL = 'http://piston:2000/api/v2/execute'

function run(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request('http://localhost/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

const pistonResult = (run: object, compile?: object) =>
  new Response(JSON.stringify({ language: 'python', version: '3.12.0', run, ...(compile ? { compile } : {}) }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

/** What Node's fetch throws when it can't connect: the system error (with its `code`) is the cause. */
const fetchFailed = (code: string) =>
  new TypeError('fetch failed', { cause: Object.assign(new Error(`getaddrinfo ${code} piston`), { code }) })

const okRun = { stdout: 'hi\n', stderr: '', output: 'hi\n', code: 0, signal: null, message: null, status: null }

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.stubEnv('LEETPREP_MODE', 'local')
  vi.stubEnv('PISTON_URL', PISTON_URL)
  fetchMock = vi.fn(async () => pistonResult(okRun))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('/api/run', () => {
  it('forwards the code to Piston with time limits and returns stdout/stderr', async () => {
    fetchMock.mockResolvedValueOnce(pistonResult({ ...okRun, stdout: 'out\n', stderr: 'warn\n', code: 0 }))

    const res = await run({ language: 'python', code: 'print("out")' })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      stage: 'run',
      stdout: 'out\n',
      stderr: 'warn\n',
      exitCode: 0,
      signal: null,
      timedOut: false,
    })
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(PISTON_URL)
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json' })
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(init.body)).toEqual({
      language: 'python',
      version: '*',
      files: [{ content: 'print("out")' }],
      run_timeout: RUN_TIMEOUT_MS,
      compile_timeout: COMPILE_TIMEOUT_MS,
    })
  })

  it('maps editor language ids to Piston language names', async () => {
    await run({ language: 'cpp', code: 'int main() {}' })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).language).toBe('c++')
  })

  it('reports a non-zero exit code and stderr from the run', async () => {
    fetchMock.mockResolvedValueOnce(
      pistonResult({ ...okRun, stdout: '', stderr: 'Traceback...\nNameError\n', code: 1 }),
    )
    const body = await (await run({ language: 'python', code: 'x' })).json()
    expect(body).toMatchObject({ stage: 'run', stderr: 'Traceback...\nNameError\n', exitCode: 1, timedOut: false })
  })

  it('returns the compile output when compilation fails, not the (skipped) run', async () => {
    fetchMock.mockResolvedValueOnce(
      pistonResult(
        { ...okRun, stdout: '', code: null },
        { stdout: '', stderr: 'main.cpp:1: error: expected ;\n', code: 1, signal: null, status: null },
      ),
    )
    const body = await (await run({ language: 'cpp', code: 'int main() {' })).json()
    expect(body).toEqual({
      stage: 'compile',
      stdout: '',
      stderr: 'main.cpp:1: error: expected ;\n',
      exitCode: 1,
      signal: null,
      timedOut: false,
    })
  })

  it('flags a run Piston killed for exceeding its time limit', async () => {
    fetchMock.mockResolvedValueOnce(
      pistonResult({ ...okRun, stdout: 'partial\n', code: null, signal: 'SIGKILL', status: 'TO', message: 'Time limit exceeded' }),
    )
    const body = await (await run({ language: 'python', code: 'while True: pass' })).json()
    expect(body).toMatchObject({ stage: 'run', stdout: 'partial\n', signal: 'SIGKILL', timedOut: true })
  })

  describe('when PISTON_URL is not set', () => {
    beforeEach(() => vi.stubEnv('PISTON_URL', ''))

    it('says the runner is not configured and never calls out', async () => {
      const res = await run({ language: 'python', code: 'print(1)' })
      expect(res.status).toBe(503)
      const body = await res.json()
      expect(body.code).toBe('runner_not_configured')
      expect(body.error).toMatch(/not configured/i)
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  it('says the runner is unreachable when Piston is not running', async () => {
    fetchMock.mockRejectedValueOnce(fetchFailed('ECONNREFUSED'))
    const res = await run({ language: 'python', code: 'print(1)' })
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.code).toBe('runner_unavailable')
    expect(body.error).toMatch(/--profile runner/)
  })

  it('says the runner is unreachable when its host does not resolve and PISTON_OPTIONAL is not set', async () => {
    fetchMock.mockRejectedValueOnce(fetchFailed('ENOTFOUND'))
    const res = await run({ language: 'python', code: 'print(1)' })
    expect(res.status).toBe(503)
    expect((await res.json()).code).toBe('runner_unavailable')
  })

  // docker-compose.yml always sets PISTON_URL, but the `piston` host only exists with the `runner` profile.
  describe('when PISTON_OPTIONAL=1', () => {
    beforeEach(() => vi.stubEnv('PISTON_OPTIONAL', '1'))

    it.each(['ENOTFOUND', 'EAI_AGAIN'])('says the runner is not configured when its host does not resolve (%s)', async (code) => {
      fetchMock.mockRejectedValueOnce(fetchFailed(code))
      const res = await run({ language: 'python', code: 'print(1)' })
      expect(res.status).toBe(503)
      const body = await res.json()
      expect(body.code).toBe('runner_not_configured')
      expect(body.error).toMatch(/not configured/i)
      expect(body.error).toMatch(/--profile runner/)
    })

    it('still says the runner is unreachable when its host resolves but nothing answers', async () => {
      fetchMock.mockRejectedValueOnce(fetchFailed('ECONNREFUSED'))
      const res = await run({ language: 'python', code: 'print(1)' })
      expect(res.status).toBe(503)
      expect((await res.json()).code).toBe('runner_unavailable')
    })

    it('runs code as usual when the runner answers', async () => {
      const res = await run({ language: 'python', code: 'print(1)' })
      expect(res.status).toBe(200)
      expect(fetchMock).toHaveBeenCalledOnce()
    })
  })

  it('gives up with 504 when Piston does not answer in time', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => {
          init.signal!.addEventListener('abort', () => reject(init.signal!.reason))
        }),
    )
    const pending = run({ language: 'python', code: 'print(1)' })
    await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS + COMPILE_TIMEOUT_MS + 10_000)
    const res = await pending
    expect(res.status).toBe(504)
    expect((await res.json()).code).toBe('runner_timeout')
  })

  it('passes on Piston’s message when it rejects the job (e.g. language not installed)', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'python-* runtime is unknown' }), { status: 400 }),
    )
    const res = await run({ language: 'python', code: 'print(1)' })
    expect(res.status).toBe(502)
    const body = await res.json()
    expect(body.code).toBe('runner_error')
    expect(body.error).toContain('python-* runtime is unknown')
  })

  it('reports a 502 when Piston answers with something that is not a result', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 200 }))
    const res = await run({ language: 'python', code: 'print(1)' })
    expect(res.status).toBe(502)
    expect((await res.json()).code).toBe('runner_error')
  })

  // Guards the editor's language picker: every language it offers must have somewhere to run.
  const inBrowser = LANGUAGES.filter(l => l.runsIn === 'browser').map(l => [l.id, l.template])
  const onPiston = LANGUAGES.flatMap(l => (l.runsIn === 'browser' ? [] : [[l.id, l.runsIn.piston, l.template]]))

  it.each(inBrowser)('leaves editor language %s to the browser sandbox', async (id, template) => {
    // The editor's in-browser runner only knows JavaScript and TypeScript.
    expect(['javascript', 'typescript']).toContain(id)
    expect((await run({ language: id, code: template })).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each(onPiston)('accepts editor language %s and sends it to Piston as %s', async (id, piston, template) => {
    expect((await run({ language: id, code: template })).status).toBe(200)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).language).toBe(piston)
  })

  describe('validation', () => {
    it('rejects a body that is not JSON', async () => {
      expect((await run('not json')).status).toBe(400)
    })

    it.each([
      [{ code: 'print(1)' }],
      [{ language: 'python' }],
      [{ language: 'python', code: 42 }],
      [{ language: 'brainfuck', code: '+' }],
      [{ language: 'javascript', code: 'console.log(1)' }],
    ])('rejects %j', async (body) => {
      expect((await run(body)).status).toBe(400)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('rejects code longer than the cap', async () => {
      const res = await run({ language: 'python', code: 'x'.repeat(MAX_CODE_LENGTH + 1) })
      expect(res.status).toBe(413)
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })
})

describe('/api/run in vercel mode', () => {
  let vercel: Awaited<ReturnType<typeof setUpVercelMode>>

  beforeEach(async () => {
    vercel = await setUpVercelMode()
  })

  it('requires a verified sign-in so it is not an open proxy', async () => {
    expect((await run({ language: 'python', code: 'print(1)' })).status).toBe(401)
    expect((await run({ language: 'python', code: 'print(1)' }, { Authorization: 'Bearer not-a-jwt' })).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('runs code for a signed-in user', async () => {
    const res = await run({ language: 'python', code: 'print(1)' }, await vercel.authFor('alice'))
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('reports "not configured" when PISTON_URL is unset, signed in or not', async () => {
    vi.stubEnv('PISTON_URL', '')
    for (const headers of [{}, await vercel.authFor('alice')]) {
      const res = await run({ language: 'python', code: 'print(1)' }, headers)
      expect(res.status).toBe(503)
      expect((await res.json()).code).toBe('runner_not_configured')
    }
  })
})
