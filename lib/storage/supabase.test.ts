import { describe, expect, it } from 'vitest'
import { createFakeSupabase } from '@/test/fake-supabase'
import { getSupabaseConfig, SupabaseCodeStore, SupabaseProgressStore } from './supabase'

describe('getSupabaseConfig', () => {
  it('uses the server-only service-role key', () => {
    expect(getSupabaseConfig({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'secret' })).toEqual({
      url: 'https://x.supabase.co',
      serviceRoleKey: 'secret',
    })
  })

  it('falls back to the public URL', () => {
    expect(
      getSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'secret' }),
    ).toEqual({ url: 'https://x.supabase.co', serviceRoleKey: 'secret' })
  })

  it('is not configured without the service-role key, even with a public anon key', () => {
    expect(
      getSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' }),
    ).toBeNull()
  })
})

describe('SupabaseProgressStore', () => {
  it('starts with no completed questions', async () => {
    const store = new SupabaseProgressStore(createFakeSupabase().client)
    expect(await store.getCompleted('u1')).toEqual([])
  })

  it('marks questions completed and not completed, idempotently', async () => {
    const store = new SupabaseProgressStore(createFakeSupabase().client)
    await store.setCompleted('u1', 'two-sum', true)
    await store.setCompleted('u1', 'two-sum', true)
    await store.setCompleted('u1', 'lru-cache', true)
    expect((await store.getCompleted('u1')).sort()).toEqual(['lru-cache', 'two-sum'])

    await store.setCompleted('u1', 'two-sum', false)
    await store.setCompleted('u1', 'missing', false)
    expect(await store.getCompleted('u1')).toEqual(['lru-cache'])
  })

  it('reads progress synced by the old browser client', async () => {
    const { client } = createFakeSupabase({ u1: { completed_questions: ['two-sum', 'lru-cache'] } })
    expect(await new SupabaseProgressStore(client).getCompleted('u1')).toEqual(['two-sum', 'lru-cache'])
  })

  it('keeps each user separate and resets only the given user', async () => {
    const store = new SupabaseProgressStore(createFakeSupabase().client)
    await store.setCompleted('u1', 'two-sum', true)
    await store.setCompleted('u2', 'lru-cache', true)
    expect(await store.getCompleted('u1')).toEqual(['two-sum'])

    await store.reset('u1')
    expect(await store.getCompleted('u1')).toEqual([])
    expect(await store.getCompleted('u2')).toEqual(['lru-cache'])
  })

  it('surfaces Supabase errors', async () => {
    const { client } = createFakeSupabase()
    client.rpc = (async () => ({ error: { message: 'boom' } })) as unknown as typeof client.rpc
    await expect(new SupabaseProgressStore(client).setCompleted('u1', 'two-sum', true)).rejects.toThrow('boom')
  })
})

describe('SupabaseCodeStore', () => {
  it('has no saved code for a new user', async () => {
    const store = new SupabaseCodeStore(createFakeSupabase().client)
    expect(await store.getAllSavedCode('u1')).toEqual({})
    expect(await store.getSavedCode('u1', 'two-sum')).toBeNull()
  })

  it('saves code per question, leaving other questions untouched', async () => {
    const store = new SupabaseCodeStore(createFakeSupabase().client)
    await store.saveCode('u1', 'two-sum', { language: 'python', code: 'print(1)' })
    await store.saveCode('u1', 'lru-cache', { language: 'go', code: 'package main' })
    await store.saveCode('u1', 'two-sum', { language: 'javascript', code: '' })

    expect(await store.getAllSavedCode('u1')).toEqual({
      'two-sum': { language: 'javascript', code: '' },
      'lru-cache': { language: 'go', code: 'package main' },
    })
    expect(await store.getSavedCode('u1', 'lru-cache')).toEqual({ language: 'go', code: 'package main' })
  })

  it('skips malformed entries written by older clients', async () => {
    const { client } = createFakeSupabase({
      u1: { saved_code: { good: { language: 'go', code: 'x' }, bad: { code: 1 }, worse: 'nope' } },
    })
    expect(await new SupabaseCodeStore(client).getAllSavedCode('u1')).toEqual({ good: { language: 'go', code: 'x' } })
  })

  it('keeps each user separate', async () => {
    const store = new SupabaseCodeStore(createFakeSupabase().client)
    await store.saveCode('u1', 'two-sum', { language: 'python', code: 'a' })
    await store.saveCode('u2', 'two-sum', { language: 'go', code: 'b' })
    expect(await store.getSavedCode('u1', 'two-sum')).toEqual({ language: 'python', code: 'a' })
    expect(await store.getSavedCode('u2', 'two-sum')).toEqual({ language: 'go', code: 'b' })
  })
})
