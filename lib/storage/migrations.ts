/**
 * Plain SQL schema migrations for the SQLite database, applied in order on startup.
 *
 * Append new migrations with the next id; never edit or reorder one that has shipped,
 * because applied ids are recorded in `schema_migrations` and skipped thereafter.
 * They live in TypeScript (not loose .sql files) so they are bundled with the server.
 */
export interface Migration {
  id: string
  sql: string
}

export const MIGRATIONS: readonly Migration[] = [
  {
    id: '0001_completed_questions',
    sql: `
      CREATE TABLE completed_questions (
        user_id      TEXT NOT NULL,
        question_id  TEXT NOT NULL,
        completed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        PRIMARY KEY (user_id, question_id)
      );
    `,
  },
  {
    id: '0002_saved_code',
    sql: `
      CREATE TABLE saved_code (
        user_id     TEXT NOT NULL,
        question_id TEXT NOT NULL,
        language    TEXT NOT NULL,
        code        TEXT NOT NULL,
        updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        PRIMARY KEY (user_id, question_id)
      );
    `,
  },
  {
    // One row per user once a localStorage import was attempted; `imported` = 0 when declined.
    id: '0003_browser_imports',
    sql: `
      CREATE TABLE browser_imports (
        user_id      TEXT PRIMARY KEY,
        imported     INTEGER NOT NULL,
        attempted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
    `,
  },
  {
    // LeetCode problem descriptions, shared by all users: the raw upstream `question` as JSON.
    id: '0004_problem_cache',
    sql: `
      CREATE TABLE problem_cache (
        slug       TEXT PRIMARY KEY,
        question   TEXT NOT NULL,
        fetched_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
    `,
  },
]
