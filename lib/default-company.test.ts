import { describe, expect, it } from 'vitest'
import { chooseCompanyId } from '@/lib/default-company'

const companies = (...ids: string[]) => ids.map(id => ({ id }))

describe('chooseCompanyId', () => {
  it('picks Amazon when nothing is selected and Amazon is present', () => {
    expect(chooseCompanyId(null, companies('google', 'amazon', 'meta'))).toBe('amazon')
  })

  it('matches Amazon case-insensitively and keeps its original id', () => {
    expect(chooseCompanyId(null, companies('google', 'Amazon'))).toBe('Amazon')
  })

  it('falls back to the first company when Amazon is absent', () => {
    expect(chooseCompanyId(null, companies('google', 'meta'))).toBe('google')
  })

  it('keeps the current selection when one is already made', () => {
    expect(chooseCompanyId('meta', companies('amazon', 'meta'))).toBe('meta')
  })

  it('returns null when nothing is selected and there are no companies', () => {
    expect(chooseCompanyId(null, [])).toBeNull()
  })
})
