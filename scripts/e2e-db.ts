/**
 * Prepara o banco EXCLUSIVO dos testes ponta a ponta (nunca o de desenvolvimento ou produção):
 * recria o esquema, aplica as migrações reais, os dados de referência e um administrador de teste.
 */
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import * as schema from "../src/server/db/schema";
import { bootstrapReferenceData } from "../src/server/db/bootstrap";
import { createUser } from "../src/server/modules/users";

const url = process.env.E2E_DATABASE_URL ?? "postgres://postgres:devpass@localhost:5432/bluemotion_e2e";
if (!/_e2e(\?|$)/.test(url)) throw new Error("Por segurança, E2E_DATABASE_URL precisa apontar para um banco cujo nome termina em _e2e");

const pool = new pg.Pool({ connectionString: url });
await pool.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; drop schema if exists pgboss cascade; create schema public;");
const db = drizzle(pool, { schema });
await migrate(db, { migrationsFolder: "./drizzle" });
await db.transaction(async (tx) => {
  await bootstrapReferenceData(tx as never);
  await createUser(tx as never, null, { name: "Admin Teste E2E", email: "admin.e2e@teste.bluemotion.local", roleKey: "admin", departmentSlug: "direcao", password: process.env.E2E_ADMIN_PASSWORD ?? "Teste-E2E-2026" });
});
await pool.end();
console.log("✔ Banco E2E pronto:", url.replace(/:[^:@/]+@/, ":***@"));
