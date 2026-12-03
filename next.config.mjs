import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectDir = path.dirname(fileURLToPath(import.meta.url))

/**
 * Builds the Next config for the given environment.
 *
 * `LEETPREP_STANDALONE=1` (set by the Dockerfile) switches on standalone output: a
 * self-contained `.next/standalone/server.js` plus only the node_modules it needs,
 * which is what the Docker image runs. Tracing is rooted at this directory so
 * server.js lands at the top of `.next/standalone` even if a parent directory has
 * its own lockfile. Everywhere else, including Vercel, the output stays at Next's
 * default, so hosted deploys build exactly as before.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {import('next').NextConfig}
 */
export function createNextConfig(env) {
  const standalone = env.LEETPREP_STANDALONE === '1'
  return {
    ...(standalone ? { output: 'standalone', outputFileTracingRoot: projectDir } : {}),
    images: {
      unoptimized: true,
    },
  }
}

export default createNextConfig(process.env)
