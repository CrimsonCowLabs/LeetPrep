'use client'

import { useState, useEffect, type Dispatch, type SetStateAction, type RefObject } from 'react'
import { apiAuthHeaders, type ApiUser } from '@/lib/api-auth'
import type { LeetPrepMode } from '@/lib/mode'

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline'

/** Calls a storage route uncached, throwing unless it answers ok. `user` (vercel mode) adds its ID token. */
export async function apiFetch(path: string, user: ApiUser | null, init: RequestInit = {}): Promise<Response> {
  const headers = { ...(init.headers as Record<string, string> | undefined), ...(await apiAuthHeaders(user)) }
  const res = await fetch(path, { cache: 'no-store', ...init, headers })
  if (!res.ok) throw new Error(`${path} responded ${res.status}`)
  return res
}

/** Vercel mode: this browser's copy (JSON under `key`, through `parse`), or null if there is none or it is unreadable. */
export function readStoredJson<T>(key: string, errorMessage: string, parse: (json: unknown) => T = (json) => json as T): T | null {
  try {
    const stored = localStorage.getItem(key)
    return stored ? parse(JSON.parse(stored)) : null
  } catch (e) {
    console.error(errorMessage, e)
    return null
  }
}

/**
 * Vercel mode: records `uid` as the account this browser holds. Signed out (or switched account):
 * the previous account's copy leaves this browser, so it is neither shown signed out nor merged
 * into the next account; returns true so the caller clears its state too.
 */
export function switchAccount(accountUidRef: RefObject<string | null>, uid: string | null, storageKey: string): boolean {
  const previousUid = accountUidRef.current
  accountUidRef.current = uid
  if (previousUid === null || previousUid === uid) return false
  localStorage.removeItem(storageKey)
  return true
}

/**
 * Loads a store for the mode and returns whether it has loaded. When /api/config answers (only ever
 * in the browser, after hydration), it sets up while rendering rather than from an effect: local mode
 * reports syncing and loads from the server (the effect below); vercel mode loads this browser's copy.
 * `loadFromServer` and `onServerLoad` (run with the server's data before it is shown) must be stable.
 */
export function useSyncedStoreLoad<T>({ mode, setData, setSyncStatus, readStored, loadFromServer, onServerLoad, loadErrorMessage }: {
  mode: LeetPrepMode | null
  setData: Dispatch<SetStateAction<T>>
  setSyncStatus: Dispatch<SetStateAction<SyncStatus>>
  readStored: () => T | null
  loadFromServer: () => Promise<T>
  onServerLoad?: (data: T) => void
  loadErrorMessage: string
}): boolean {
  const [isLoaded, setIsLoaded] = useState(false)
  const [modeSeen, setModeSeen] = useState<typeof mode>(null)
  if (modeSeen !== mode) {
    setModeSeen(mode)
    if (mode === 'local') setSyncStatus('syncing')
    if (mode === 'vercel') {
      const stored = readStored()
      if (stored) setData(stored)
      setIsLoaded(true)
    }
  }

  // Local mode: load from the server
  useEffect(() => {
    if (mode !== 'local') return

    let cancelled = false
    loadFromServer()
      .then((loaded) => {
        if (cancelled) return
        onServerLoad?.(loaded)
        setData(loaded)
        setSyncStatus('synced')
      })
      .catch((e) => {
        if (cancelled) return
        console.error(loadErrorMessage, e)
        setSyncStatus('offline')
      })
      .finally(() => {
        if (!cancelled) setIsLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [mode, setData, setSyncStatus, loadFromServer, onServerLoad, loadErrorMessage])

  return isLoaded
}
