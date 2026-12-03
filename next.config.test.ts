import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import nextConfig, { createNextConfig } from './next.config.mjs'

describe('createNextConfig', () => {
  it('keeps the default output (as deployed on Vercel) when LEETPREP_STANDALONE is unset', () => {
    expect(createNextConfig({}).output).toBeUndefined()
    expect(createNextConfig({ LEETPREP_STANDALONE: '' }).output).toBeUndefined()
    expect(createNextConfig({ LEETPREP_STANDALONE: '0' }).output).toBeUndefined()
  })

  it('builds standalone output for the Docker image when LEETPREP_STANDALONE=1', () => {
    expect(createNextConfig({ LEETPREP_STANDALONE: '1' }).output).toBe('standalone')
  })

  it('traces standalone output from this project, so server.js sits at the top of .next/standalone', () => {
    const projectDir = path.dirname(fileURLToPath(import.meta.url))
    expect(createNextConfig({ LEETPREP_STANDALONE: '1' }).outputFileTracingRoot).toBe(projectDir)
    expect(createNextConfig({}).outputFileTracingRoot).toBeUndefined()
  })

  it('keeps the image settings either way', () => {
    expect(createNextConfig({}).images).toEqual({ unoptimized: true })
    expect(createNextConfig({ LEETPREP_STANDALONE: '1' }).images).toEqual({ unoptimized: true })
  })

  it('is what next.config.mjs exports for this process', () => {
    expect(nextConfig).toEqual(createNextConfig(process.env))
  })
})
