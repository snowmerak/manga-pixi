import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { runMigrations } from "./schema";

export const DEFAULT_DB_FILENAME = "manga-pixi.sqlite";

export function resolveDataDir(overrideDir?: string): string {
  const configured = overrideDir ?? process.env.MANGA_PIXI_DATA_DIR;
  if (configured?.trim()) {
    return path.resolve(configured.trim());
  }
  return path.join(process.cwd(), "data");
}

/**
 * Opens a SQLite database connection, configures WAL + foreign keys, and runs migrations.
 * Pass `":memory:"` for isolated in-memory unit tests.
 */
export function openDatabase(dbPath?: string): DatabaseSync {
  const targetPath =
    dbPath ?? path.join(resolveDataDir(), DEFAULT_DB_FILENAME);

  if (targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath, { timeout: 5000 });
  if (targetPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");

  runMigrations(db);
  return db;
}
