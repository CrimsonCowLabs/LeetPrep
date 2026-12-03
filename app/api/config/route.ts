import { NextResponse } from 'next/server'
import { getLeetPrepMode } from '@/lib/mode'

// Read LEETPREP_MODE per request so the same build works in either mode.
export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json(
    { mode: getLeetPrepMode() },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
