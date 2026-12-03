import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { MIGRATIONS, type Migration } from './migrations'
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
