import { getLeetPrepMode } from '@/lib/mode'

// Runs once when the server starts: an invalid LEETPREP_MODE must stop the
// server immediately instead of surfacing later on the first request.
export async function register() {
  try {
    const mode = getLeetPrepMode()
    console.log(`LeetPrep running in ${mode} mode`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    if (process.env.NEXT_RUNTIME === 'nodejs') process.exit(1)
    throw error
  }
}
