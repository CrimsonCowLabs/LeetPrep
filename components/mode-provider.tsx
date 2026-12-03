'use client'

import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { DEFAULT_LEETPREP_MODE, isLeetPrepMode, type LeetPrepMode } from '@/lib/mode'

interface ModeContextType {
  /** `null` until /api/config has answered. */
  mode: LeetPrepMode | null
}

const ModeContext = createContext<ModeContextType>({ mode: null })

export const useLeetPrepMode = () => useContext(ModeContext)

async function fetchLeetPrepMode(): Promise<LeetPrepMode> {
  try {
    const res = await fetch('/api/config', { cache: 'no-store' })
    if (!res.ok) throw new Error(`/api/config responded ${res.status}`)
    const { mode } = await res.json()
    if (!isLeetPrepMode(mode)) throw new Error(`/api/config returned unknown mode ${JSON.stringify(mode)}`)
    return mode
  } catch (error) {
    // Fall back to the default so hosted deploys keep working as before.
    console.error('Failed to load app config, assuming default mode:', error)
    return DEFAULT_LEETPREP_MODE
  }
}

/** Learns the LEETPREP_MODE from the server at runtime (not from a build-time variable). */
export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<LeetPrepMode | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchLeetPrepMode().then((m) => {
      if (!cancelled) setMode(m)
    })
    return () => {
      cancelled = true
    }
  }, [])

  return <ModeContext.Provider value={{ mode }}>{children}</ModeContext.Provider>
}
