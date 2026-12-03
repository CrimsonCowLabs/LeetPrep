'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { useAuth } from '@/components/auth-provider'
import { useLeetPrepMode } from '@/components/mode-provider'

const STORAGE_KEY = 'saved-code-v1'

/** Local mode: how long typing must pause before a question's code is sent to the server. */
export const SAVE_DEBOUNCE_MS = 1000

interface SavedCodeEntry {
  language: string
  code: string
}

type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline'

// Local mode: the server (SQLite behind /api/code) is the source of truth.
async function loadCodeFromServer(): Promise<Record<string, SavedCodeEntry>> {
  const res = await fetch('/api/code', { cache: 'no-store' })
  if (!res.ok) throw new Error(`/api/code responded ${res.status}`)
  const { savedCode } = await res.json()
  return savedCode as Record<string, SavedCodeEntry>
}

async function saveCodeToServer(questionId: string, entry: SavedCodeEntry, keepalive = false): Promise<void> {
  const res = await fetch('/api/code', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questionId, ...entry }),
    cache: 'no-store',
    keepalive,
  })
  if (!res.ok) throw new Error(`/api/code responded ${res.status}`)
}

const sameEntry = (a: SavedCodeEntry | undefined, b: SavedCodeEntry) =>
  a !== undefined && a.language === b.language && a.code === b.code

export function useSavedCode() {
  const [savedCodeMap, setSavedCodeMap] = useState<Record<string, SavedCodeEntry>>({})
  const [isLoaded, setIsLoaded] = useState(false)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local')
  const { user } = useAuth()
  const { mode } = useLeetPrepMode()

  // Local mode bookkeeping: what the server is known to hold, and saves waiting out the debounce.
  const serverLoadedRef = useRef(false)
  const persistedRef = useRef<Record<string, SavedCodeEntry>>({})
  const pendingRef = useRef(new Map<string, { entry: SavedCodeEntry; timer: ReturnType<typeof setTimeout> }>())
  const writeChainRef = useRef<Promise<void>>(Promise.resolve())

  // Load from the server in local mode, otherwise from localStorage
  useEffect(() => {
    if (mode === null) return // still waiting for /api/config

    if (mode === 'local') {
      let cancelled = false
      setSyncStatus('syncing')
      loadCodeFromServer()
        .then((savedCode) => {
          if (cancelled) return
          persistedRef.current = { ...savedCode }
          serverLoadedRef.current = true
          setSavedCodeMap(savedCode)
          setSyncStatus('synced')
        })
        .catch((e) => {
          if (cancelled) return
          // Without knowing what the server holds, saving could overwrite it, so saves stay off.
          console.error('Failed to load saved code from server', e)
          setSyncStatus('offline')
        })
        .finally(() => {
          if (!cancelled) setIsLoaded(true)
        })
      return () => {
        cancelled = true
      }
    }

    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) {
        setSavedCodeMap(JSON.parse(stored))
      }
    } catch (e) {
      console.error('Failed to load saved code', e)
    } finally {
      setIsLoaded(true)
    }
  }, [mode])

  // Sync with Supabase when user logs in
  useEffect(() => {
    // Wait for /api/config so this runs once; local mode has no login (code lives on the server).
    if (mode === null || mode === 'local') return

    if (!user || !supabase || !isSupabaseConfigured) {
      setSyncStatus('local')
      return
    }

    const syncFromSupabase = async () => {
      setSyncStatus('syncing')
      const sb = supabase!

      const { data, error } = await sb
        .from('user_progress')
        .select('saved_code')
        .eq('user_id', user.uid)
        .single()

      if (error && error.code !== 'PGRST116') {
        console.error('Supabase fetch saved_code error:', error)
        setSyncStatus('offline')
        return
      }

      const cloudCode: Record<string, SavedCodeEntry> = (data?.saved_code as Record<string, SavedCodeEntry>) || {}

      // Merge: local takes precedence (most recent edits)
      const localStored = localStorage.getItem(STORAGE_KEY)
      let localCode: Record<string, SavedCodeEntry> = {}
      if (localStored) {
        try { localCode = JSON.parse(localStored) } catch { }
      }

      const merged = { ...cloudCode, ...localCode }

      // If local has extras, push to cloud
      if (Object.keys(localCode).length > 0) {
        await sb
          .from('user_progress')
          .upsert({
            user_id: user.uid,
            saved_code: merged,
          }, { onConflict: 'user_id' })
      }

      setSavedCodeMap(merged)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged))
      setSyncStatus('synced')
    }

    syncFromSupabase()
  }, [user, mode])

  // Sends one question's code; writes go out one at a time so they land in order.
  const sendToServer = useCallback((questionId: string, entry: SavedCodeEntry, keepalive = false) => {
    setSyncStatus('syncing')
    writeChainRef.current = writeChainRef.current.then(async () => {
      try {
        await saveCodeToServer(questionId, entry, keepalive)
        persistedRef.current[questionId] = entry
        if (pendingRef.current.size === 0) setSyncStatus('synced')
      } catch (e) {
        // Keep the edit on screen; the next save of this question tries again.
        console.error('Failed to save code to server', e)
        setSyncStatus('offline')
      }
    })
  }, [])

  const flushPendingSaves = useCallback((keepalive: boolean) => {
    for (const [questionId, { entry, timer }] of pendingRef.current) {
      clearTimeout(timer)
      pendingRef.current.delete(questionId)
      sendToServer(questionId, entry, keepalive)
    }
  }, [sendToServer])

  // Don't lose the last few keystrokes when the editor closes or the tab goes away.
  useEffect(() => {
    if (mode !== 'local') return
    const onPageHide = () => flushPendingSaves(true)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      flushPendingSaves(true)
    }
  }, [mode, flushPendingSaves])

  const saveCodeOnServer = useCallback((questionId: string, entry: SavedCodeEntry) => {
    if (!serverLoadedRef.current) return // don't overwrite code we haven't seen

    setSavedCodeMap(prev => ({ ...prev, [questionId]: entry }))

    const pending = pendingRef.current.get(questionId)
    if (pending) clearTimeout(pending.timer)
    pendingRef.current.delete(questionId)
    if (sameEntry(persistedRef.current[questionId], entry)) return

    const timer = setTimeout(() => {
      pendingRef.current.delete(questionId)
      sendToServer(questionId, entry)
    }, SAVE_DEBOUNCE_MS)
    pendingRef.current.set(questionId, { entry, timer })
  }, [sendToServer])

  const saveCode = useCallback((questionId: string, language: string, code: string) => {
    if (mode === null) return // not loaded yet: the editor only has its template, and we don't know where to save
    if (mode === 'local') return saveCodeOnServer(questionId, { language, code })

    setSavedCodeMap(prev => {
      const updated = { ...prev, [questionId]: { language, code } }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))

      if (user && supabase && isSupabaseConfigured) {
        const sb = supabase
        setSyncStatus('syncing')
        sb
          .from('user_progress')
          .upsert({
            user_id: user.uid,
            saved_code: updated,
          }, { onConflict: 'user_id' })
          .then(({ error }) => {
            if (error) {
              console.error('Supabase save code error:', error)
              setSyncStatus('offline')
            } else {
              setSyncStatus('synced')
            }
          })
      }

      return updated
    })
  }, [user, mode, saveCodeOnServer])

  const getSavedCode = useCallback((questionId: string): SavedCodeEntry | null => {
    return savedCodeMap[questionId] ?? null
  }, [savedCodeMap])

  return { saveCode, getSavedCode, isLoaded, syncStatus }
}
