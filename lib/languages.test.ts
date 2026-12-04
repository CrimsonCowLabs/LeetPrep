import { describe, expect, it } from 'vitest'
import { LANGUAGES, PISTON_LANGUAGES } from './languages'

describe('LANGUAGES', () => {
  it('lists the picker languages in order, JavaScript first', () => {
    expect(LANGUAGES.map(l => l.id)).toEqual(['javascript', 'python', 'java', 'cpp', 'typescript', 'go', 'rust', 'ruby'])
  })

  it('has unique ids', () => {
    expect(new Set(LANGUAGES.map(l => l.id)).size).toBe(LANGUAGES.length)
  })
})

describe('PISTON_LANGUAGES', () => {
  it('maps every server-run language to its Piston name, and nothing else', () => {
    expect(PISTON_LANGUAGES).toEqual({
      python: 'python',
      java: 'java',
      cpp: 'c++',
      go: 'go',
      rust: 'rust',
      ruby: 'ruby',
    })
  })
})
