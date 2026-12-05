'use client'

import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, createContext, useContext, ReactNode } from 'react'
import { useAuth } from '@/components/auth-provider'
import { apiAuthHeaders, type ApiUser } from '@/lib/api-auth'
import { readBrowserData } from '@/lib/browser-import'
import { useLeetPrepMode } from '@/components/mode-provider'

const STORAGE_KEY = 'completed-questions-v1'

type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline'

interface CompletionContextType {
  toggleCompletion: (questionId: string) => void
  isCompleted: (questionId: string) => boolean
  isLoaded: boolean
  syncStatus: SyncStatus
  resetProgress: () => void
}

const CompletionContext = createContext<CompletionContextType>({
  toggleCompletion: () => {},
  isCompleted: () => false,
  isLoaded: false,
  syncStatus: 'local',
  resetProgress: () => {},
})

/**
 * Calls /api/progress. Local mode: the server (SQLite) is the source of truth and
 * `user` is null. Vercel mode: only for a signed-in `user`, whose ID token goes along.
 */
async function progressRequest(user: ApiUser | null, init: RequestInit = {}): Promise<string[]> {
  const headers = { ...(init.headers as Record<string, string> | undefined), ...(await apiAuthHeaders(user)) }
  const res = await fetch('/api/progress', { cache: 'no-store', ...init, headers })
  if (!res.ok) throw new Error(`/api/progress responded ${res.status}`)
  const { completed } = await res.json()
  return completed as string[]
}

const putCompletion = (user: ApiUser | null, questionId: string, completed: boolean) =>
  progressRequest(user, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questionId, completed }),
  })

// Confetti celebration effect
const triggerConfetti = async () => {
  if (typeof window === 'undefined') return
  
  const confetti = (await import('canvas-confetti')).default
  const duration = 3000
  const animationEnd = Date.now() + duration
  const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 9999 }

  function randomInRange(min: number, max: number) {
    return Math.random() * (max - min) + min
  }

  const interval: ReturnType<typeof setInterval> = setInterval(function () {
    const timeLeft = animationEnd - Date.now()

    if (timeLeft <= 0) {
      return clearInterval(interval)
    }

    const particleCount = 50 * (timeLeft / duration)

    confetti({
      ...defaults,
      particleCount,
      origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 }
    })
    confetti({
      ...defaults,
      particleCount,
      origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 }
    })
  }, 250)
}

/** Vercel mode: this browser's copy of the completed questions, or null if there is none. */
function readStoredCompleted(): Set<string> | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored ? new Set(JSON.parse(stored)) : null
  } catch (e) {
    console.error('Failed to load completion status', e)
    return null
  }
}

export function CompletionProvider({ children }: { children: ReactNode }) {
  const [completed, setCompleted] = useState<Set<string>>(new Set())
  const [isLoaded, setIsLoaded] = useState(false)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local')
  const { user } = useAuth()
  const { mode } = useLeetPrepMode()
  // Latest completed set, so quick successive toggles don't read a stale render's state.
  // Updates write it straight away; the layout effect catches up with loads after each commit.
  const completedRef = useRef(completed)
  useLayoutEffect(() => {
    completedRef.current = completed
  }, [completed])

  // When /api/config answers (only ever in the browser, after hydration), set up for the mode
  // while rendering rather than from an effect. Local mode starts loading from the server
  // (the effect below), so it reports syncing. Vercel mode loads this browser's copy.
  const [modeSeen, setModeSeen] = useState<typeof mode>(null)
  if (modeSeen !== mode) {
    setModeSeen(mode)
    if (mode === 'local') setSyncStatus('syncing')
    if (mode === 'vercel') {
      const stored = readStoredCompleted()
      if (stored) setCompleted(stored)
      setIsLoaded(true)
    }
  }

  // Local mode: load from the server
  useEffect(() => {
    if (mode !== 'local') return

    let cancelled = false
    progressRequest(null)
      .then((questions) => {
        if (cancelled) return
        setCompleted(new Set(questions))
        setSyncStatus('synced')
      })
      .catch((e) => {
        if (cancelled) return
        console.error('Failed to load progress from server', e)
        setSyncStatus('offline')
      })
      .finally(() => {
        if (!cancelled) setIsLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [mode])

  // Vercel mode: the sign-in sync and writes for the signed-in user go out one at a time so they land in order.
  const writeChainRef = useRef<Promise<void>>(Promise.resolve())
  // Vercel mode: changes made while the sign-in sync runs, re-applied over its merged result.
  const changedDuringSyncRef = useRef<{ reset: boolean; toggled: Map<string, boolean> } | null>(null)
  // Vercel mode: the account whose progress this provider (and this browser) holds, if any.
  const accountUidRef = useRef<string | null>(null)

  // Vercel mode: when a user signs in, merge this browser's progress with their account's.
  useEffect(() => {
    // Wait for /api/config so this runs once; local mode has no login (progress lives on the server).
    if (mode === null || mode === 'local') return

    // Signed out (or switched account): the previous account's progress leaves this browser,
    // so it is neither shown signed out nor merged into the next account.
    const previousUid = accountUidRef.current
    accountUidRef.current = user?.uid ?? null
    if (previousUid !== null && previousUid !== accountUidRef.current) {
      localStorage.removeItem(STORAGE_KEY)
      completedRef.current = new Set()
      setCompleted(completedRef.current)
    }

    if (!user) {
      setSyncStatus('local')
      return
    }

    let cancelled = false
    const syncWithAccount = async () => {
      try {
        const cloud = new Set(await progressRequest(user))
        const local = readBrowserData()?.completed ?? []
        // Questions completed in this browser before signing in are added to the account.
        for (const questionId of local) {
          if (cancelled) return
          if (!cloud.has(questionId)) await putCompletion(user, questionId, true)
        }
        if (cancelled) return

        // Toggles and resets made meanwhile are queued behind this sync; keep them on screen too.
        const changed = changedDuringSyncRef.current
        const merged = changed?.reset ? new Set<string>() : new Set<string>([...cloud, ...local])
        for (const [questionId, nowCompleted] of changed?.toggled ?? []) {
          if (nowCompleted) merged.add(questionId)
          else merged.delete(questionId)
        }
        changedDuringSyncRef.current = null
        completedRef.current = merged
        setCompleted(merged)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(merged)))
        setSyncStatus('synced')
      } catch (e) {
        if (cancelled) return
        changedDuringSyncRef.current = null
        console.error('Failed to sync progress with your account', e)
        setSyncStatus('offline')
      }
    }

    setSyncStatus('syncing')
    changedDuringSyncRef.current = { reset: false, toggled: new Map() }
    writeChainRef.current = writeChainRef.current.then(syncWithAccount)
    return () => {
      cancelled = true
      changedDuringSyncRef.current = null
    }
  }, [user, mode])

  /** Vercel mode: queues a write for the signed-in user, reporting how it went. */
  const writeForUser = useCallback((write: () => Promise<unknown>) => {
    setSyncStatus('syncing')
    writeChainRef.current = writeChainRef.current.then(write).then(
      () => setSyncStatus('synced'),
      (e) => {
        console.error('Failed to save progress to your account', e)
        setSyncStatus('offline')
      },
    )
  }, [])

  /** Flips one question in the on-screen state (optimistically); returns whether it is now completed. */
  const flipCompletion = useCallback((questionId: string) => {
    const nowCompleted = !completedRef.current.has(questionId)
    const next = new Set(completedRef.current)
    if (nowCompleted) next.add(questionId)
    else next.delete(questionId)
    completedRef.current = next
    setCompleted(next)
    if (nowCompleted) triggerConfetti()
    return { nowCompleted, next }
  }, [])

  // After a failed write, show what the server actually holds (if it can be reached).
  const reloadFromServer = useCallback(async () => {
    try {
      setCompleted(new Set(await progressRequest(null)))
    } catch (e) {
      console.error('Failed to reload progress from server', e)
    }
    setSyncStatus('offline')
  }, [])

  const toggleCompletionOnServer = useCallback(async (questionId: string) => {
    const { nowCompleted } = flipCompletion(questionId)

    setSyncStatus('syncing')
    try {
      await putCompletion(null, questionId, nowCompleted)
      setSyncStatus('synced')
    } catch (e) {
      console.error('Failed to save progress to server', e)
      await reloadFromServer()
    }
  }, [flipCompletion, reloadFromServer])

  const toggleCompletion = useCallback((questionId: string) => {
    if (mode === null) return // not loaded yet: the list isn't shown, and we don't know where to save
    if (mode === 'local') return void toggleCompletionOnServer(questionId)

    // Vercel mode: this browser keeps a copy, and the signed-in user's account gets the change.
    const { nowCompleted, next } = flipCompletion(questionId)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(next)))
    changedDuringSyncRef.current?.toggled.set(questionId, nowCompleted)
    if (user) writeForUser(() => putCompletion(user, questionId, nowCompleted))
  }, [user, mode, flipCompletion, toggleCompletionOnServer, writeForUser])

  const resetProgress = useCallback(async () => {
    completedRef.current = new Set()
    setCompleted(completedRef.current)

    if (mode === 'local') {
      setSyncStatus('syncing')
      try {
        await progressRequest(null, { method: 'DELETE' })
        setSyncStatus('synced')
      } catch (e) {
        console.error('Failed to reset progress on server', e)
        await reloadFromServer()
      }
      return
    }

    localStorage.removeItem(STORAGE_KEY)
    if (changedDuringSyncRef.current) changedDuringSyncRef.current = { reset: true, toggled: new Map() }
    if (user) writeForUser(() => progressRequest(user, { method: 'DELETE' }))
  }, [user, mode, reloadFromServer, writeForUser])

  const isCompleted = useCallback((questionId: string) => completed.has(questionId), [completed])

  return (
    <CompletionContext.Provider value={{ toggleCompletion, isCompleted, isLoaded, syncStatus, resetProgress }}>
      {children}
    </CompletionContext.Provider>
  )
}

export const useCompletion = () => useContext(CompletionContext)