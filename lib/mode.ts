/**
 * Runtime switch deciding how the app runs.
 *
 * - `vercel` (default): hosted deploy with Google sign-in (Firebase) and cloud sync.
 * - `local`: self-hosted, no login; the app acts as a single implicit user.
 *
 * Read on the server from `LEETPREP_MODE` at request time (never baked in at build),
 * so one build/image can run in either mode. Clients learn it from `/api/config`.
 */
export const LEETPREP_MODES = ['local', 'vercel'] as const

export type LeetPrepMode = (typeof LEETPREP_MODES)[number]

export const DEFAULT_LEETPREP_MODE: LeetPrepMode = 'vercel'

export function isLeetPrepMode(value: unknown): value is LeetPrepMode {
  return typeof value === 'string' && (LEETPREP_MODES as readonly string[]).includes(value)
}

/** Parses a raw `LEETPREP_MODE` value; unset/empty means the default. Throws on anything else. */
export function parseLeetPrepMode(value: string | undefined): LeetPrepMode {
  if (value === undefined || value === '') return DEFAULT_LEETPREP_MODE
  if (isLeetPrepMode(value)) return value
  throw new Error(
    `Invalid LEETPREP_MODE "${value}": expected one of ${LEETPREP_MODES.join(', ')} (or unset for ${DEFAULT_LEETPREP_MODE}).`,
  )
}

/** Server-side: the mode for this process. Reusable from any route handler. */
export function getLeetPrepMode(env: Record<string, string | undefined> = process.env): LeetPrepMode {
  return parseLeetPrepMode(env.LEETPREP_MODE)
}
