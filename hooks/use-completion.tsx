'use client'

import React, { useState, useEffect, useCallback, useRef, createContext, useContext, ReactNode } from 'react'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { useAuth } from '@/components/auth-provider'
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

// Local mode: the server (SQLite behind /api/progress) is the source of truth.
async function progressRequest(init?: RequestInit): Promise<string[]> {
  const res = await fetch('/api/progress', { cache: 'no-store', ...init })
  if (!res.ok) throw new Error(`/api/progress responded ${res.status}`)
  const { completed } = await res.json()
  return completed as string[]
}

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

  const interval: any = setInterval(function () {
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

export function CompletionProvider({ children }: { children: ReactNode }) {
  const [completed, setCompleted] = useState<Set<string>>(new Set())
  const [isLoaded, setIsLoaded] = useState(false)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local')
  const { user } = useAuth()
  const { mode } = useLeetPrepMode()

  // Load from the server in local mode, otherwise from localStorage
  useEffect(() => {
    if (mode === null) return // still waiting for /api/config

    if (mode === 'local') {
      let cancelled = false
      setSyncStatus('syncing')
      progressRequest()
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
    }

    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) {
        setCompleted(new Set(JSON.parse(stored)))
      }
    } catch (e) {
      console.error('Failed to load completion status', e)
    } finally {
      setIsLoaded(true)
    }
  }, [mode])

  // Sync with Supabase when user logs in
  useEffect(() => {
    // Wait for /api/config so this runs once; local mode has no login (progress lives on the server).
    if (mode === null || mode === 'local') return

    if (!user) {
      setSyncStatus('local')
      return
    }

    const syncFromSupabase = async () => {
      setSyncStatus('syncing')
      
      if (!supabase || !isSupabaseConfigured) {
        setSyncStatus('local')
        return
      }

      const { data, error } = await supabase
        .from('user_progress')
        .select('completed_questions')
        .eq('user_id', user.uid)
        .single()

      if (error && error.code !== 'PGRST116') {
        console.error('Supabase fetch error:', error)
        setSyncStatus('offline')
        return
      }

        const cloudQuestions = (data?.completed_questions || []) as string[]
        const cloudSet = new Set(cloudQuestions)

      // Get local data
      const localStored = localStorage.getItem(STORAGE_KEY)
      let localSet = new Set<string>()
      if (localStored) {
        try {
          localSet = new Set(JSON.parse(localStored))
        } catch (e) {
          console.error('Failed to parse local storage', e)
        }
      }

      // Merge local and cloud
      const merged = new Set<string>([...cloudSet, ...localSet])
      
      // If local has extras, push to cloud
      if (localSet.size > cloudSet.size) {
        await supabase
          .from('user_progress')
          .upsert({ 
            user_id: user.uid, 
            completed_questions: Array.from(merged) 
          }, { onConflict: 'user_id' })
      }

      setCompleted(merged)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(merged)))
      setSyncStatus('synced')
    }

    syncFromSupabase()
  }, [user, mode])

  const saveToSupabase = async (questions: string[]) => {
    if (!user || !supabase || !isSupabaseConfigured) {
      setSyncStatus('local')
      return
    }
    
    setSyncStatus('syncing')
    const { error } = await supabase
      .from('user_progress')
      .upsert({ 
        user_id: user.uid, 
        completed_questions: questions 
      }, { onConflict: 'user_id' })

    if (error) {
      console.error('Supabase save error:', error)
      setSyncStatus('offline')
    } else {
      setSyncStatus('synced')
    }
  }

  // Latest completed set, so quick successive toggles don't read a stale render's state.
  const completedRef = useRef(completed)
  completedRef.current = completed

  // After a failed write, show what the server actually holds (if it can be reached).
  const reloadFromServer = useCallback(async () => {
    try {
      setCompleted(new Set(await progressRequest()))
    } catch (e) {
      console.error('Failed to reload progress from server', e)
    }
    setSyncStatus('offline')
  }, [])

  const toggleCompletionOnServer = useCallback(async (questionId: string) => {
    const nowCompleted = !completedRef.current.has(questionId)
    const next = new Set(completedRef.current)
    if (nowCompleted) next.add(questionId)
    else next.delete(questionId)
    completedRef.current = next
    setCompleted(next) // optimistic
    if (nowCompleted) triggerConfetti()

    setSyncStatus('syncing')
    try {
      await progressRequest({
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, completed: nowCompleted }),
      })
      setSyncStatus('synced')
    } catch (e) {
      console.error('Failed to save progress to server', e)
      await reloadFromServer()
    }
  }, [reloadFromServer])

  const toggleCompletion = useCallback((questionId: string) => {
    if (mode === null) return // not loaded yet: the list isn't shown, and we don't know where to save
    if (mode === 'local') return void toggleCompletionOnServer(questionId)

    setCompleted((prev) => {
      const newSet = new Set(prev)
      const wasCompleted = newSet.has(questionId)

      if (wasCompleted) {
        newSet.delete(questionId)
      } else {
        newSet.add(questionId)
        triggerConfetti()
      }

      // Save to localStorage
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(newSet)))

      // Save to Supabase if logged in
      if (user) {
        saveToSupabase(Array.from(newSet))
      }

      return newSet
    })
  }, [user, mode, toggleCompletionOnServer])

  const resetProgress = useCallback(async () => {
    setCompleted(new Set())

    if (mode === 'local') {
      setSyncStatus('syncing')
      try {
        await progressRequest({ method: 'DELETE' })
        setSyncStatus('synced')
      } catch (e) {
        console.error('Failed to reset progress on server', e)
        await reloadFromServer()
      }
      return
    }

    localStorage.removeItem(STORAGE_KEY)

    if (user && supabase && isSupabaseConfigured) {
      setSyncStatus('syncing')
      const { error } = await supabase
        .from('user_progress')
        .upsert({ 
          user_id: user.uid, 
          completed_questions: [] 
        }, { onConflict: 'user_id' })

      if (error) {
        console.error('Supabase reset error:', error)
        setSyncStatus('offline')
      } else {
        setSyncStatus('synced')
      }
    }
  }, [user, mode, reloadFromServer])

  const isCompleted = useCallback((questionId: string) => completed.has(questionId), [completed])

  return (
    <CompletionContext.Provider value={{ toggleCompletion, isCompleted, isLoaded, syncStatus, resetProgress }}>
      {children}
    </CompletionContext.Provider>
  )
}

export const useCompletion = () => useContext(CompletionContext)