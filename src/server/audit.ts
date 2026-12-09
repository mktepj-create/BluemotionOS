import type { Tx } from "./db/client";
import { auditLog } from "./db/schema";
import type { Actor } from "./auth/rbac";

/** Remove campos sensíveis antes de gravar no histórico. */
function scrub(v: unknown): unknown {
  if (!v || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(scrub);
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (/password|token|secret|hash/i.test(k)) continue;
    out[k] = val instanceof Date ? val.toISOString() : scrub(val);
  }
  return out;
}

export async function audit(
  tx: Tx,
  actor: Actor | null,
  action: string,
  data: { entityType?: string; entityId?: string | null; before?: unknown; after?: unknown; metadata?: Record<string, unknown> } = {},
) {
  await tx.insert(auditLog).values({
    actorType: actor?.type ?? "system",
    actorUserId: actor?.userId ?? null,
    agentKey: actor?.agentKey ?? null,
    action,
    entityType: data.entityType ?? null,
    entityId: data.entityId ?? null,
    before: data.before === undefined ? null : scrub(data.before),
    after: data.after === undefined ? null : scrub(data.after),
    ip: actor?.ip ?? null,
    metadata: data.metadata ?? null,
  });
}
