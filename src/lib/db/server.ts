import "server-only";

import type { DatabaseSync } from "node:sqlite";

import { openDatabase, resolveDataDir } from "./connection";

let cachedDb: DatabaseSync | undefined;

export function getDataDir(): string {
  return resolveDataDir();
}

/**
 * Returns the process-wide SQLite connection singleton for Next.js server routes.
 */
export function getDb(): DatabaseSync {
  if (!cachedDb) {
    cachedDb = openDatabase();
  }
  return cachedDb;
}
