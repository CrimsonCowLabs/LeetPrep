'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '@/components/auth-provider'
import { apiAuthHeaders, type ApiUser } from '@/lib/api-auth'
import { readBrowserData } from '@/lib/browser-import'
import { useLeetPrepMode } from '@/components/mode-provider'
import { LANGUAGES } from '@/lib/languages'
import { isStarterCode } from '@/lib/starter-code'

const STORAGE_KEY = 'saved-code-v1'

interface SavedCodeEntry {
  language: string
  code: string
  /**
   * Vercel mode, this browser's copy only: the code is the editor's untouched starter
   * template, so signing in never lets it replace code saved on the account.
   */
  template?: true
}

type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline'

// Local mode: the server (SQLite behind /api/code) is the source of truth, and `user` is null.
// Vercel mode: only called for a signed-in `user`, whose ID token goes along.
async function loadCodeFromServer(user: ApiUser | null): Promise<Record<string, SavedCodeEntry>> {
  const res = await fetch('/api/code', { cache: 'no-store', headers: await apiAuthHeaders(user) })
  if (!res.ok) throw new Error(`/api/code responded ${res.status}`)
  const { savedCode } = await res.json()
  return savedCode as Record<string, SavedCodeEntry>
}

async function saveCodeToServer(user: ApiUser | null, questionId: string, entry: SavedCodeEntry): Promise<void> {
  const res = await fetch('/api/code', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(await apiAuthHeaders(user)) },
    body: JSON.stringify({ questionId, language: entry.language, code: entry.code }),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`/api/code responded ${res.status}`)
}

const sameEntry = (a: SavedCodeEntry | undefined, b: SavedCodeEntry) =>
  a !== undefined && a.language === b.language && a.code === b.code

/** This browser's saved code, keeping the `template` marks that `readBrowserData` drops. */
function readBrowserCode(): Record<string, SavedCodeEntry> {
  const browserCode: Record<string, SavedCodeEntry> = { ...readBrowserData()?.savedCode }
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    for (const questionId of Object.keys(browserCode)) {
      if (stored?.[questionId]?.template === true) browserCode[questionId] = { ...browserCode[questionId], template: true }
    }
  } catch {
    // Unreadable marks: treat the code as edits, as before.
  }
  return browserCode
}

/**
 * Whether a browser entry is the editor's untouched starter template: marked as one, or,
 * for code saved before the editor marked templates, exactly a language's default template
 * or a problem's starter code (see `isStarterCode`).
 */
function isUntouchedTemplate(entry: SavedCodeEntry): boolean {
  return (
    entry.template === true ||
    LANGUAGES.some((l) => l.id === entry.language && l.template === entry.code) ||
    isStarterCode(entry.code, entry.language)
  )
}

/**
 * Vercel mode, on sign-in: this browser's code wins over the account's (it holds the
 * latest edits), except an untouched template, which never replaces the account's code.
 * Returns the merged code and the browser entries the account still needs.
 */
function mergeCodeOnSignIn(
  accountCode: Record<string, SavedCodeEntry>,
  browserCode: Record<string, SavedCodeEntry>,
): { merged: Record<string, SavedCodeEntry>; toSend: [string, SavedCodeEntry][] } {
  const merged = { ...accountCode }
  const toSend: [string, SavedCodeEntry][] = []
  for (const [questionId, entry] of Object.entries(browserCode)) {
    if (accountCode[questionId] && isUntouchedTemplate(entry)) continue
    merged[questionId] = entry
    if (!sameEntry(accountCode[questionId], entry)) toSend.push([questionId, entry])
  }
  return { merged, toSend }
}

/** Vercel mode: this browser's copy of the saved code, or null if there is none. */
function readStoredCode(): Record<string, SavedCodeEntry> | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return stored ? JSON.parse(stored) : null
  } catch (e) {
    console.error('Failed to load saved code', e)
    return null
  }
}

export function useSavedCode() {
  const [savedCodeMap, setSavedCodeMap] = useState<Record<string, SavedCodeEntry>>({})
  const [isLoaded, setIsLoaded] = useState(false)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local')
  const { user } = useAuth()
  const { mode } = useLeetPrepMode()

  // Server bookkeeping (local mode, and vercel mode once signed in). The editor debounces
  // typing; this hook sends each save it gets.
  const serverLoadedRef = useRef(false)
  // What the server holds once every sent write lands, so unchanged code isn't sent again.
  const sentRef = useRef<Record<string, SavedCodeEntry>>({})
  // Questions whose latest write failed; status stays offline until each is saved again.
  const failedRef = useRef(new Set<string>())
  const writeChainRef = useRef<Promise<void>>(Promise.resolve())
  // Vercel mode: the account whose code this hook (and this browser) holds, if any.
  const accountUidRef = useRef<string | null>(null)

  // When /api/config answers (only ever in the browser, after hydration) or the user changes,
  // set up for them while rendering rather than from the effects below. Local mode starts
  // loading from the server (the effect below), so it reports syncing. Vercel mode loads this
  // browser's copy, and with nobody signed in keeps code in this browser only.
  const [seen, setSeen] = useState<{ mode: typeof mode; user: typeof user }>({ mode: null, user: null })
  if (seen.mode !== mode || seen.user !== user) {
    setSeen({ mode, user })
    if (seen.mode !== mode && mode === 'local') setSyncStatus('syncing')
    if (seen.mode !== mode && mode === 'vercel') {
      const stored = readStoredCode()
      if (stored) setSavedCodeMap(stored)
      setIsLoaded(true)
    }
    if (mode === 'vercel' && !user) setSyncStatus('local')
  }

  // Local mode: load from the server
  useEffect(() => {
    if (mode !== 'local') return

    let cancelled = false
    loadCodeFromServer(null)
      .then((savedCode) => {
        if (cancelled) return
        sentRef.current = { ...savedCode }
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
  }, [mode])

  // Vercel mode: when a user signs in, merge this browser's saved code with their account's.
  useEffect(() => {
    // Wait for /api/config so this runs once; local mode has no login (code lives on the server).
    if (mode === null || mode === 'local') return

    // Nothing is sent for this account until its code has been loaded (see saveCodeOnServer).
    serverLoadedRef.current = false
    sentRef.current = {}
    failedRef.current.clear()

    // Signed out (or switched account): the previous account's code leaves this browser,
    // so it is neither shown signed out nor merged into the next account.
    const previousUid = accountUidRef.current
    accountUidRef.current = user?.uid ?? null
    if (previousUid !== null && previousUid !== accountUidRef.current) {
      localStorage.removeItem(STORAGE_KEY)
      setSavedCodeMap({})
    }

    if (!user) return // syncStatus is already 'local' (set while rendering, above)

    let cancelled = false
    const syncWithAccount = async () => {
      setSyncStatus('syncing')
      try {
        const cloudCode = await loadCodeFromServer(user)
        const { merged, toSend } = mergeCodeOnSignIn(cloudCode, readBrowserCode())
        for (const [questionId, entry] of toSend) {
          if (cancelled) return
          await saveCodeToServer(user, questionId, entry)
        }
        if (cancelled) return

        sentRef.current = { ...merged }
        serverLoadedRef.current = true
        setSavedCodeMap(merged)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged))
        setSyncStatus('synced')
      } catch (e) {
        if (cancelled) return
        console.error('Failed to sync saved code with your account', e)
        setSyncStatus('offline')
      }
    }

    syncWithAccount()
    return () => {
      cancelled = true
    }
  }, [user, mode])

  // Sends one question's code (for `user` in vercel mode). Writes go out one at a time so they land in order.
  const saveCodeOnServer = useCallback((questionId: string, entry: SavedCodeEntry, user: ApiUser | null) => {
    if (!serverLoadedRef.current) return // don't overwrite code we haven't seen

    setSavedCodeMap(prev => ({ ...prev, [questionId]: entry }))
    if (sameEntry(sentRef.current[questionId], entry)) return
    sentRef.current[questionId] = entry

    setSyncStatus('syncing')
    writeChainRef.current = writeChainRef.current.then(async () => {
      try {
        await saveCodeToServer(user, questionId, entry)
        failedRef.current.delete(questionId)
      } catch (e) {
        // Keep the edit on screen, and let the next save of this question try again.
        console.error('Failed to save code to server', e)
        failedRef.current.add(questionId)
        if (sentRef.current[questionId] === entry) delete sentRef.current[questionId]
      }
      setSyncStatus(failedRef.current.size === 0 ? 'synced' : 'offline')
    })
  }, [])

  /** `template`: the code is the editor's untouched starter template (only vercel mode uses this). */
  const saveCode = useCallback((questionId: string, language: string, code: string, options: { template?: boolean } = {}) => {
    if (mode === null) return // not loaded yet: the editor only has its template, and we don't know where to save
    if (mode === 'local') return saveCodeOnServer(questionId, { language, code }, null)

    // Vercel mode: this browser keeps a copy; once signed in and synced, the account gets it too.
    // (Edits made before the sign-in sync finishes are in localStorage, which that sync sends.)
    const entry: SavedCodeEntry = options.template ? { language, code, template: true } : { language, code }
    setSavedCodeMap(prev => {
      const updated = { ...prev, [questionId]: entry }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
      return updated
    })
    if (user) saveCodeOnServer(questionId, entry, user)
  }, [user, mode, saveCodeOnServer])

  const getSavedCode = useCallback((questionId: string): SavedCodeEntry | null => {
    return savedCodeMap[questionId] ?? null
  }, [savedCodeMap])

  return { saveCode, getSavedCode, isLoaded, syncStatus }
}
