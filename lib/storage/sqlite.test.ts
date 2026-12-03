import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MIGRATIONS } from './migrations'
import {
  openSqliteDatabase,
  SqliteBrowserImportStore,
  SqliteCodeStore,
  SqliteProblemCache,
  SqliteProgressStore,
} from './sqlite'

let dir: string
let dbPath: string

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leetprep-sqlite-'))
  dbPath = path.join(dir, 'nested', 'leetprep.db')
})

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('openSqliteDatabase', () => {
  it('creates the parent directory and the database file', () => {
    const db = openSqliteDatabase(dbPath)
    db.close()
    expect(fs.existsSync(dbPath)).toBe(true)
  })

  it('applies every migration once and records it', () => {
    const db = openSqliteDatabase(dbPath)
    const applied = db.prepare('SELECT id FROM schema_migrations ORDER BY id').pluck().all()
    expect(applied).toEqual(MIGRATIONS.map((m) => m.id))
    db.close()
  })

  it('is idempotent: reopening does not re-run or fail on applied migrations', () => {
    openSqliteDatabase(dbPath).close()
    const db = openSqliteDatabase(dbPath)
    const count = db.prepare('SELECT COUNT(*) FROM schema_migrations').pluck().get()
    expect(count).toBe(MIGRATIONS.length)
    db.close()
  })
})

describe('SqliteProgressStore', () => {
  it('starts with no completed questions', async () => {
    const store = new SqliteProgressStore(openSqliteDatabase(dbPath))
    expect(await store.getCompleted('u1')).toEqual([])
  })

  it('marks questions completed and not completed', async () => {
    const store = new SqliteProgressStore(openSqliteDatabase(dbPath))
    await store.setCompleted('u1', 'two-sum', true)
    await store.setCompleted('u1', 'lru-cache', true)
    expect((await store.getCompleted('u1')).sort()).toEqual(['lru-cache', 'two-sum'])

    await store.setCompleted('u1', 'two-sum', false)
    expect(await store.getCompleted('u1')).toEqual(['lru-cache'])
  })

  it('treats repeated marks as no-ops', async () => {
    const store = new SqliteProgressStore(openSqliteDatabase(dbPath))
    await store.setCompleted('u1', 'two-sum', true)
    await store.setCompleted('u1', 'two-sum', true)
    await store.setCompleted('u1', 'missing', false)
    expect(await store.getCompleted('u1')).toEqual(['two-sum'])
  })

  it('keeps each user separate', async () => {
    const store = new SqliteProgressStore(openSqliteDatabase(dbPath))
    await store.setCompleted('u1', 'two-sum', true)
    await store.setCompleted('u2', 'lru-cache', true)
    expect(await store.getCompleted('u1')).toEqual(['two-sum'])
    expect(await store.getCompleted('u2')).toEqual(['lru-cache'])
  })

  it('resets only the given user', async () => {
    const store = new SqliteProgressStore(openSqliteDatabase(dbPath))
    await store.setCompleted('u1', 'two-sum', true)
    await store.setCompleted('u2', 'lru-cache', true)
    await store.reset('u1')
    expect(await store.getCompleted('u1')).toEqual([])
    expect(await store.getCompleted('u2')).toEqual(['lru-cache'])
  })

  it('persists across reopening the database', async () => {
    const db = openSqliteDatabase(dbPath)
    await new SqliteProgressStore(db).setCompleted('u1', 'two-sum', true)
    db.close()

    const reopened = new SqliteProgressStore(openSqliteDatabase(dbPath))
    expect(await reopened.getCompleted('u1')).toEqual(['two-sum'])
  })
})

describe('SqliteCodeStore', () => {
  it('has no saved code for a fresh database', async () => {
    const store = new SqliteCodeStore(openSqliteDatabase(dbPath))
    expect(await store.getSavedCode('u1', 'two-sum')).toBeNull()
    expect(await store.getAllSavedCode('u1')).toEqual({})
  })

  it('saves and loads code per question with its language', async () => {
    const store = new SqliteCodeStore(openSqliteDatabase(dbPath))
    await store.saveCode('u1', 'two-sum', { language: 'python', code: 'print(1)' })
    await store.saveCode('u1', 'lru-cache', { language: 'go', code: 'package main' })

    expect(await store.getSavedCode('u1', 'two-sum')).toEqual({ language: 'python', code: 'print(1)' })
    expect(await store.getAllSavedCode('u1')).toEqual({
      'two-sum': { language: 'python', code: 'print(1)' },
      'lru-cache': { language: 'go', code: 'package main' },
    })
  })

  it('overwrites the previous code and language for a question', async () => {
    const store = new SqliteCodeStore(openSqliteDatabase(dbPath))
    await store.saveCode('u1', 'two-sum', { language: 'python', code: 'print(1)' })
    await store.saveCode('u1', 'two-sum', { language: 'javascript', code: '' })
    expect(await store.getAllSavedCode('u1')).toEqual({ 'two-sum': { language: 'javascript', code: '' } })
  })

  it('keeps each user separate', async () => {
    const store = new SqliteCodeStore(openSqliteDatabase(dbPath))
    await store.saveCode('u1', 'two-sum', { language: 'python', code: 'a' })
    await store.saveCode('u2', 'two-sum', { language: 'go', code: 'b' })
    expect(await store.getSavedCode('u1', 'two-sum')).toEqual({ language: 'python', code: 'a' })
    expect(await store.getSavedCode('u2', 'two-sum')).toEqual({ language: 'go', code: 'b' })
  })

  it('persists across reopening the database', async () => {
    const db = openSqliteDatabase(dbPath)
    await new SqliteCodeStore(db).saveCode('u1', 'two-sum', { language: 'rust', code: 'fn main() {}' })
    db.close()

    const reopened = new SqliteCodeStore(openSqliteDatabase(dbPath))
    expect(await reopened.getSavedCode('u1', 'two-sum')).toEqual({ language: 'rust', code: 'fn main() {}' })
  })
})

describe('SqliteBrowserImportStore', () => {
  const browserData = {
    completed: ['two-sum', 'lru-cache'],
    savedCode: { 'two-sum': { language: 'python', code: 'print(1)' } },
  }

  function stores() {
    const db = openSqliteDatabase(dbPath)
    return {
      db,
      imports: new SqliteBrowserImportStore(db),
      progress: new SqliteProgressStore(db),
      code: new SqliteCodeStore(db),
    }
  }

  it('copies browser data in when the user has no data on the server', async () => {
    const { imports, progress, code } = stores()
    expect(await imports.importOnce('u1', browserData)).toBe(true)
    expect((await progress.getCompleted('u1')).sort()).toEqual(['lru-cache', 'two-sum'])
    expect(await code.getAllSavedCode('u1')).toEqual(browserData.savedCode)
  })

  it('imports nothing when the user already has completed questions', async () => {
    const { imports, progress, code } = stores()
    await progress.setCompleted('u1', 'valid-anagram', true)
    expect(await imports.importOnce('u1', browserData)).toBe(false)
    expect(await progress.getCompleted('u1')).toEqual(['valid-anagram'])
    expect(await code.getAllSavedCode('u1')).toEqual({})
  })

  it('imports nothing when the user already has saved code', async () => {
    const { imports, progress, code } = stores()
    await code.saveCode('u1', 'two-sum', { language: 'go', code: 'package main' })
    expect(await imports.importOnce('u1', browserData)).toBe(false)
    expect(await progress.getCompleted('u1')).toEqual([])
    expect(await code.getAllSavedCode('u1')).toEqual({ 'two-sum': { language: 'go', code: 'package main' } })
  })

  it('imports at most once, even after the server data is cleared', async () => {
    const { imports, progress, code } = stores()
    expect(await imports.importOnce('u1', { completed: ['two-sum'], savedCode: {} })).toBe(true)
    await progress.reset('u1')

    expect(await imports.importOnce('u1', browserData)).toBe(false)
    expect(await progress.getCompleted('u1')).toEqual([])
    expect(await code.getAllSavedCode('u1')).toEqual({})
  })

  it('does not import later once an import was declined because the server had data', async () => {
    const { imports, progress } = stores()
    await progress.setCompleted('u1', 'valid-anagram', true)
    expect(await imports.importOnce('u1', browserData)).toBe(false)
    await progress.reset('u1')

    expect(await imports.importOnce('u1', browserData)).toBe(false)
    expect(await progress.getCompleted('u1')).toEqual([])
  })

  it('keeps each user separate', async () => {
    const { imports, progress } = stores()
    expect(await imports.importOnce('u1', browserData)).toBe(true)
    expect(await imports.importOnce('u2', { completed: ['valid-anagram'], savedCode: {} })).toBe(true)
    expect(await progress.getCompleted('u2')).toEqual(['valid-anagram'])
  })

  it('remembers the import across reopening the database', async () => {
    const first = stores()
    expect(await first.imports.importOnce('u1', { completed: ['two-sum'], savedCode: {} })).toBe(true)
    await first.progress.reset('u1')
    first.db.close()

    const { imports, progress } = stores()
    expect(await imports.importOnce('u1', browserData)).toBe(false)
    expect(await progress.getCompleted('u1')).toEqual([])
  })
})

describe('SqliteProblemCache', () => {
  const question = {
    title: 'Two Sum',
    titleSlug: 'two-sum',
    content: '<p>x</p>',
    topicTags: [{ name: 'Array', slug: 'array' }],
  }

  it('returns null for a slug that was never stored', async () => {
    const db = openSqliteDatabase(dbPath)
    expect(await new SqliteProblemCache(db).get('two-sum')).toBeNull()
    db.close()
  })

  it('round-trips a stored problem, keeping each slug separate', async () => {
    const db = openSqliteDatabase(dbPath)
    const cache = new SqliteProblemCache(db)
    await cache.set('two-sum', question)
    expect(await cache.get('two-sum')).toEqual(question)
    expect(await cache.get('valid-anagram')).toBeNull()
    db.close()
  })

  it('replaces an earlier entry for the same slug', async () => {
    const db = openSqliteDatabase(dbPath)
    const cache = new SqliteProblemCache(db)
    await cache.set('two-sum', question)
    await cache.set('two-sum', { ...question, title: 'Two Sum II' })
    expect(await cache.get('two-sum')).toEqual({ ...question, title: 'Two Sum II' })
    db.close()
  })

  it('keeps entries across reopening the database', async () => {
    const first = openSqliteDatabase(dbPath)
    await new SqliteProblemCache(first).set('two-sum', question)
    first.close()

    const db = openSqliteDatabase(dbPath)
    expect(await new SqliteProblemCache(db).get('two-sum')).toEqual(question)
    db.close()
  })
})
