import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;
/** Transação ou conexão principal — serviços aceitam ambos. */
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0] | DB;

const globalForDb = globalThis as unknown as { __bmPool?: pg.Pool; __bmDb?: DB };

export function getPool(): pg.Pool {
  if (!globalForDb.__bmPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL não configurada");
    globalForDb.__bmPool = new pg.Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 10) });
  }
  return globalForDb.__bmPool;
}

export function getDb(): DB {
  if (!globalForDb.__bmDb) globalForDb.__bmDb = drizzle(getPool(), { schema });
  return globalForDb.__bmDb;
}

export async function closeDb() {
  await globalForDb.__bmPool?.end();
  globalForDb.__bmPool = undefined;
  globalForDb.__bmDb = undefined;
}

export { schema };
