import "dotenv/config";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getDb, closeDb } from "./client";

export async function runMigrations() {
  await migrate(getDb(), { migrationsFolder: "./drizzle" });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMigrations()
    .then(() => { console.log("✔ Migrações aplicadas"); return closeDb(); })
    .catch(async (e) => { console.error("✖ Falha nas migrações:", e); await closeDb(); process.exit(1); });
}
