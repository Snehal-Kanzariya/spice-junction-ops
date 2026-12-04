import type Database from "better-sqlite3";

/** The restaurant's fixed layout: 28 tables across 3 sections. */
export const SECTIONS = [
  { id: "indoor", name: "Indoor", sortOrder: 1 },
  { id: "patio", name: "Patio", sortOrder: 2 },
  { id: "private", name: "Private Dining", sortOrder: 3 },
] as const;

// Capacities per section, in table-number order.
const LAYOUT: Record<string, number[]> = {
  // Tables 1-16
  indoor: [2, 2, 2, 2, 4, 4, 4, 4, 4, 4, 4, 4, 6, 6, 6, 8],
  // Tables 17-24
  patio: [2, 2, 2, 4, 4, 4, 4, 6],
  // Tables 25-28
  private: [6, 6, 8, 8],
};

/** Inserts sections and tables if the database is empty. Safe to call on every start. */
export function seedIfEmpty(db: Database.Database) {
  const count = (db.prepare("SELECT COUNT(*) AS n FROM dining_tables").get() as { n: number }).n;
  if (count > 0) return;

  const now = new Date().toISOString();
  const insertSection = db.prepare(
    "INSERT OR IGNORE INTO sections (id, name, sort_order) VALUES (?, ?, ?)"
  );
  const insertTable = db.prepare(
    "INSERT INTO dining_tables (number, section_id, capacity, status, updated_at) VALUES (?, ?, ?, 'free', ?)"
  );

  db.transaction(() => {
    let number = 1;
    for (const s of SECTIONS) {
      insertSection.run(s.id, s.name, s.sortOrder);
      for (const capacity of LAYOUT[s.id]) {
        insertTable.run(number++, s.id, capacity, now);
      }
    }
  })();
}
