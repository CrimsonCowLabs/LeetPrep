import { getLeetPrepMode } from '@/lib/mode'

// Runs once when the server starts: an invalid LEETPREP_MODE, or (in local mode)
// a database that can't be opened or migrated, must stop the server immediately
// instead of surfacing later on the first request.
export async function register() {
  try {
    const mode = getLeetPrepMode()
    console.log(`LeetPrep running in ${mode} mode`)

    if (mode === 'local' && process.env.NEXT_RUNTIME === 'nodejs') {
      // Loaded only here so the native SQLite module never reaches the edge runtime.
      const { initServerStorage } = await import('@/lib/storage')
      console.log(`LeetPrep database ready at ${initServerStorage()}`)
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    if (process.env.NEXT_RUNTIME === 'nodejs') process.exit(1)
    throw error
  }
}
