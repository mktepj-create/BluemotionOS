import { eq } from "drizzle-orm";
import type { Tx } from "../db/client";
import { settings } from "../db/schema";
import { assertCan, type Actor } from "../auth/rbac";
import { audit } from "../audit";

/** Interruptores gerais. ai.paused e automations.paused interrompem execuções automatizadas imediatamente. */
export const SETTING_KEYS = { aiPaused: "ai.paused", automationsPaused: "automations.paused" } as const;

export async function getSetting<T>(tx: Tx, key: string, fallback: T): Promise<T> {
  const [row] = await tx.select().from(settings).where(eq(settings.key, key));
  return row ? (row.value as T) : fallback;
}

export async function setSetting(tx: Tx, actor: Actor, key: string, value: unknown) {
  assertCan(actor, "settings.manage");
  const before = await getSetting(tx, key, null);
  await tx.insert(settings).values({ key, value: value as never, updatedBy: actor.userId }).onConflictDoUpdate({ target: settings.key, set: { value: value as never, updatedBy: actor.userId, updatedAt: new Date() } });
  await audit(tx, actor, "settings.update", { entityType: "setting", entityId: key, before, after: value });
}

export async function isAiPaused(tx: Tx) { return getSetting<boolean>(tx, SETTING_KEYS.aiPaused, false); }
export async function areAutomationsPaused(tx: Tx) {
  return process.env.AUTOMATIONS_PAUSED === "true" || (await getSetting<boolean>(tx, SETTING_KEYS.automationsPaused, false));
}
