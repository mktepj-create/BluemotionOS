import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import * as schema from "../src/server/db/schema";

/** Recria o banco de teste do zero, aplica as migrações reais e os dados de referência. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres:devpass@localhost:5432/bluemotion_test";
  const pool = new pg.Pool({ connectionString: url });
  await pool.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; drop schema if exists pgboss cascade; create schema public;");
  const db = drizzle(pool, { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  const { bootstrapReferenceData } = await import("../src/server/db/bootstrap");
  await db.transaction((tx) => bootstrapReferenceData(tx as never));
  await pool.end();
}
