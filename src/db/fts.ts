import { sql } from 'drizzle-orm';
import type { DinacharyaDb } from './types';

export interface FtsSetupResult {
  ftsEnabled: boolean;
}

/**
 * Converts arbitrary user input into a safe SQLite FTS5 prefix MATCH expression.
 * Example: 'Pay rent (C++)' -> '"Pay"* "rent"* "C"*'
 * Returns null when the input contains no searchable tokens.
 */
export function buildFts5MatchQuery(rawQuery: string): string | null {
  const cleaned = rawQuery
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .trim();

  if (!cleaned) {
    return null;
  }

  const tokens = cleaned
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
    .slice(0, 12);

  if (tokens.length === 0) {
    return null;
  }

  return tokens.map((token) => `"${token.replace(/"/g, '""')}"*`).join(' ');
}

/**
 * Idempotently initializes the external-content FTS5 virtual table and sync triggers
 * on tasks(title, notes). Gracefully returns { ftsEnabled: false } if the current
 * SQLite build (e.g. a non-FTS5 test WASM) does not include the fts5 module.
 */
export function ensureTasksFts(db: DinacharyaDb): FtsSetupResult {
  try {
    db.run(
      sql.raw(`
        CREATE VIRTUAL TABLE IF NOT EXISTS tasks_fts USING fts5(
          title,
          notes,
          content='tasks',
          content_rowid='rowid'
        );
      `)
    );

    db.run(
      sql.raw(`
        CREATE TRIGGER IF NOT EXISTS tasks_fts_ai AFTER INSERT ON tasks BEGIN
          INSERT INTO tasks_fts(rowid, title, notes)
          VALUES (new.rowid, new.title, new.notes);
        END;
      `)
    );

    db.run(
      sql.raw(`
        CREATE TRIGGER IF NOT EXISTS tasks_fts_ad AFTER DELETE ON tasks BEGIN
          INSERT INTO tasks_fts(tasks_fts, rowid, title, notes)
          VALUES('delete', old.rowid, old.title, old.notes);
        END;
      `)
    );

    db.run(
      sql.raw(`
        CREATE TRIGGER IF NOT EXISTS tasks_fts_au AFTER UPDATE ON tasks BEGIN
          INSERT INTO tasks_fts(tasks_fts, rowid, title, notes)
          VALUES('delete', old.rowid, old.title, old.notes);
          INSERT INTO tasks_fts(rowid, title, notes)
          VALUES (new.rowid, new.title, new.notes);
        END;
      `)
    );

    db.run(sql.raw(`INSERT INTO tasks_fts(tasks_fts) VALUES('rebuild');`));
    return { ftsEnabled: true };
  } catch {
    return { ftsEnabled: false };
  }
}

export function isTasksFtsAvailable(db: DinacharyaDb): boolean {
  try {
    const row = db.get<{ name: string }>(
      sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tasks_fts'`
    );
    return row?.name === 'tasks_fts';
  } catch {
    return false;
  }
}
