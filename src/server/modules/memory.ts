import { z } from "zod";
import { and, desc, eq, isNull, sql, inArray } from "drizzle-orm";
import type { Tx } from "../db/client";
import { aiMemory, users } from "../db/schema";
import { assertCan, can, type Actor } from "../auth/rbac";
import { audit } from "../audit";
import { NotFoundError } from "../errors";

/**
 * Memória do Jarvis. Cada registro guarda origem, data, confiabilidade e classificação.
 * Registros substituídos não são apagados: ficam marcados (superseded) para não confundir passado com presente.
 */
export const memoryInput = z.object({
  scope: z.enum(["company", "client", "project", "process", "user", "conversation", "decision", "operational"]),
  subjectType: z.string().max(40).nullish(),
  subjectId: z.string().max(80).nullish(),
  content: z.string().trim().min(5).max(4000),
  source: z.string().trim().min(2).max(200),
  sourceRef: z.string().max(300).nullish(),
  confidence: z.enum(["confirmed", "reported", "inferred"]).default("reported"),
  classification: z.enum(["public", "internal", "confidential", "strategic", "personal"]).default("internal"),
  supersedesId: z.string().uuid().nullish(),
});

/** Quais classificações cada ator pode ler. Estratégico e confidencial exigem permissões específicas. */
export function readableClasses(actor: Actor) {
  const c: ("public" | "internal" | "confidential" | "strategic" | "personal")[] = ["public", "internal"];
  if (can(actor, "finance.view") || can(actor, "proposals.view_costs")) c.push("confidential");
  if (can(actor, "dashboard.view_financial")) c.push("strategic");
  if (can(actor, "users.manage")) c.push("personal");
  return c;
}

export async function addMemory(tx: Tx, actor: Actor, raw: z.input<typeof memoryInput>) {
  const input = memoryInput.parse(raw);
  if (input.scope === "company" || input.scope === "process") assertCan(actor, "memory.manage", "Somente gestores podem registrar memória da empresa e de processos");
  if (!readableClasses(actor).includes(input.classification)) assertCan(actor, "memory.manage");
  const { supersedesId, ...data } = input;
  const [row] = await tx.insert(aiMemory).values({ ...data, createdBy: actor.userId }).returning();
  if (supersedesId) {
    const [old] = await tx.select().from(aiMemory).where(eq(aiMemory.id, supersedesId));
    if (!old) throw new NotFoundError("Memória anterior não encontrada");
    await tx.update(aiMemory).set({ supersededAt: new Date(), supersededBy: row.id }).where(eq(aiMemory.id, supersedesId));
  }
  await audit(tx, actor, "memory.add", { entityType: "memory", entityId: row.id, after: row });
  return row;
}

export async function searchMemory(tx: Tx, actor: Actor, opts: { q?: string; scope?: string; subjectType?: string; subjectId?: string; includeSuperseded?: boolean; limit?: number }) {
  const conds = [inArray(aiMemory.classification, readableClasses(actor))];
  if (!opts.includeSuperseded) conds.push(isNull(aiMemory.supersededAt));
  if (opts.scope) conds.push(eq(aiMemory.scope, opts.scope as "company"));
  if (opts.subjectType) conds.push(eq(aiMemory.subjectType, opts.subjectType));
  if (opts.subjectId) conds.push(eq(aiMemory.subjectId, opts.subjectId));
  // Memória de usuário é privada de quem a criou.
  conds.push(sql`(${aiMemory.scope} <> 'user' or ${aiMemory.createdBy} = ${actor.userId})`);
  const q = opts.q?.trim();
  const rank = q ? sql<number>`ts_rank(to_tsvector('portuguese', ${aiMemory.content}), plainto_tsquery('portuguese', ${q}))` : sql<number>`0`;
  if (q) conds.push(sql`(to_tsvector('portuguese', ${aiMemory.content}) @@ plainto_tsquery('portuguese', ${q}) or ${aiMemory.content} ilike ${"%" + q + "%"})`);
  return tx.select({ m: aiMemory, author: users.name, rank }).from(aiMemory).leftJoin(users, eq(users.id, aiMemory.createdBy))
    .where(and(...conds)).orderBy(desc(rank), desc(aiMemory.validFrom)).limit(opts.limit ?? 20)
    .then((rows) => rows.map((r) => ({ ...r.m, author: r.author })));
}
