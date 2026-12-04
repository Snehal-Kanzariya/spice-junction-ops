import "server-only";
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { runMigrations } from "./migrations";
import { seedIfEmpty } from "./seed";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "spice-junction.db");

// Reuse one connection across hot reloads in development.
const globalForDb = globalThis as unknown as { __sjDb?: Database.Database };

export function getDb(): Database.Database {
  if (globalForDb.__sjDb) return globalForDb.__sjDb;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  runMigrations(db);
  seedIfEmpty(db);

  globalForDb.__sjDb = db;
  return db;
}
