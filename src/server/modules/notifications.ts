import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "../db/client";
import { notifications } from "../db/schema";
import type { Actor } from "../auth/rbac";

export type NewNotification = {
  userId: string; kind: string; title: string; body?: string | null; link?: string | null;
  entityType?: string | null; entityId?: string | null; dedupeKey?: string | null;
};

/** Cria notificação; se dedupeKey já existir, não duplica. Retorna true se criou. */
export async function notify(tx: Tx, n: NewNotification): Promise<boolean> {
  const rows = await tx.insert(notifications).values({
    userId: n.userId, kind: n.kind, title: n.title, body: n.body ?? null, link: n.link ?? null,
    entityType: n.entityType ?? null, entityId: n.entityId ?? null, dedupeKey: n.dedupeKey ?? null,
  }).onConflictDoNothing({ target: notifications.dedupeKey }).returning({ id: notifications.id });
  return rows.length > 0;
}

export async function listNotifications(tx: Tx, actor: Actor, opts: { unreadOnly?: boolean; limit?: number } = {}) {
  return tx.select().from(notifications)
    .where(and(eq(notifications.userId, actor.userId!), opts.unreadOnly ? isNull(notifications.readAt) : undefined))
    .orderBy(desc(notifications.createdAt)).limit(opts.limit ?? 50);
}

export async function unreadCount(tx: Tx, userId: string) {
  const [r] = await tx.select({ n: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return r.n;
}

export async function markRead(tx: Tx, actor: Actor, id?: string) {
  await tx.update(notifications).set({ readAt: new Date() })
    .where(and(eq(notifications.userId, actor.userId!), isNull(notifications.readAt), id ? eq(notifications.id, id) : undefined));
}
