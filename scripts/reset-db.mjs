// Deletes the local database so the app re-creates it with all 28 tables Free on next start.
// Stop the app before running: npm run db:reset
import fs from "node:fs";
import path from "node:path";

const dir = path.join(process.cwd(), "data");
let removed = 0;
for (const f of ["spice-junction.db", "spice-junction.db-wal", "spice-junction.db-shm"]) {
  const p = path.join(dir, f);
  if (fs.existsSync(p)) {
    fs.rmSync(p);
    removed++;
  }
}
console.log(removed ? "Database reset. Start the app to rebuild the floor." : "No database found - nothing to reset.");
