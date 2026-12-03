// Messages the sandbox iframe posts to the page. Everything is a plain string so it survives
// structured cloning, and every message carries the channel and the run's id.

export const SANDBOX_CHANNEL = 'leetprep-js-sandbox'

export type ConsoleLevel = 'log' | 'info' | 'warn' | 'error'

export type SandboxMessage =
  | { type: 'console'; level: ConsoleLevel; text: string }
  | { type: 'done' }
  | { type: 'error'; message: string }

const LEVELS: readonly ConsoleLevel[] = ['log', 'info', 'warn', 'error']

function isConsoleLevel(value: unknown): value is ConsoleLevel {
  return LEVELS.includes(value as ConsoleLevel)
}

/** Returns the message if `data` is a well-formed message for run `id`, otherwise null. */
export function parseSandboxMessage(data: unknown, id: string): SandboxMessage | null {
  if (typeof data !== 'object' || data === null) return null
  const m = data as Record<string, unknown>
  if (m.channel !== SANDBOX_CHANNEL || m.id !== id) return null
  switch (m.type) {
    case 'console':
      return isConsoleLevel(m.level) && typeof m.text === 'string'
        ? { type: 'console', level: m.level, text: m.text }
        : null
    case 'done':
      return { type: 'done' }
    case 'error':
      return typeof m.message === 'string' ? { type: 'error', message: m.message } : null
    default:
      return null
  }
}
