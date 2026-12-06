import type { Company } from '@/lib/data'

/**
 * The company to select once the companies list has loaded: the current
 * selection if there is one, otherwise Amazon if present, otherwise the first
 * company, or null when there are none.
 */
export function chooseCompanyId(
  current: string | null,
  companies: readonly Pick<Company, 'id'>[]
): string | null {
  if (current) return current
  const amazon = companies.find(c => c.id.toLowerCase() === 'amazon')
  return amazon?.id ?? companies[0]?.id ?? null
}
