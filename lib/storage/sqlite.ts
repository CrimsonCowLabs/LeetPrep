import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { MIGRATIONS, type Migration } from './migrations'
import type { CodeStore, SavedCode } from './code-store'
import type { ProgressStore } from './progress-store'

export type SqliteDatabase = Database.Database

/**
 * Opens (creating if needed) the SQLite database at `dbPath` and applies any
 * pending migrations. Safe to call repeatedly on the same file.
 */
export function openSqliteDatabase(dbPath: string): SqliteDatabase {
  fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true })
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  migrate(db, MIGRATIONS)
  return db
}

function migrate(db: SqliteDatabase, migrations: readonly Migration[]) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id         TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `)
  const isApplied = db.prepare('SELECT 1 FROM schema_migrations WHERE id = ?').pluck()
  const record = db.prepare('INSERT INTO schema_migrations (id) VALUES (?)')

  for (const migration of migrations) {
    // Each migration and its record commit together, so a failure leaves nothing half-applied.
    db.transaction(() => {
      if (isApplied.get(migration.id)) return
      db.exec(migration.sql)
      record.run(migration.id)
    }).immediate()
  }
}

export class SqliteProgressStore implements ProgressStore {
  private readonly selectCompleted
  private readonly insertCompleted
  private readonly deleteCompleted
  private readonly deleteAll

  constructor(db: SqliteDatabase) {
    this.selectCompleted = db
      .prepare<[string], string>('SELECT question_id FROM completed_questions WHERE user_id = ? ORDER BY completed_at, question_id')
      .pluck()
    this.insertCompleted = db.prepare<[string, string]>(
      'INSERT OR IGNORE INTO completed_questions (user_id, question_id) VALUES (?, ?)',
    )
    this.deleteCompleted = db.prepare<[string, string]>(
      'DELETE FROM completed_questions WHERE user_id = ? AND question_id = ?',
    )
    this.deleteAll = db.prepare<[string]>('DELETE FROM completed_questions WHERE user_id = ?')
  }

  async getCompleted(userId: string): Promise<string[]> {
    return this.selectCompleted.all(userId)
  }

  async setCompleted(userId: string, questionId: string, completed: boolean): Promise<void> {
    if (completed) this.insertCompleted.run(userId, questionId)
    else this.deleteCompleted.run(userId, questionId)
  }

  async reset(userId: string): Promise<void> {
    this.deleteAll.run(userId)
  }
}

export class SqliteCodeStore implements CodeStore {
  private readonly selectAll
  private readonly selectOne
  private readonly upsert

  constructor(db: SqliteDatabase) {
    this.selectAll = db.prepare<[string], { question_id: string } & SavedCode>(
      'SELECT question_id, language, code FROM saved_code WHERE user_id = ? ORDER BY question_id',
    )
    this.selectOne = db.prepare<[string, string], SavedCode>(
      'SELECT language, code FROM saved_code WHERE user_id = ? AND question_id = ?',
    )
    this.upsert = db.prepare<[string, string, string, string]>(`
      INSERT INTO saved_code (user_id, question_id, language, code) VALUES (?, ?, ?, ?)
      ON CONFLICT (user_id, question_id) DO UPDATE SET
        language   = excluded.language,
        code       = excluded.code,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    `)
  }

  async getAllSavedCode(userId: string): Promise<Record<string, SavedCode>> {
    const all: Record<string, SavedCode> = {}
    for (const { question_id, language, code } of this.selectAll.all(userId)) {
      all[question_id] = { language, code }
    }
    return all
  }

  async getSavedCode(userId: string, questionId: string): Promise<SavedCode | null> {
    const row = this.selectOne.get(userId, questionId)
    return row ? { language: row.language, code: row.code } : null
  }

  async saveCode(userId: string, questionId: string, { language, code }: SavedCode): Promise<void> {
    this.upsert.run(userId, questionId, language, code)
  }
}
