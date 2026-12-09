import { eq } from "drizzle-orm";
import type { Tx } from "../db/client";
import { users, rolePermissions, departmentPermissions, userPermissionOverrides, roles } from "../db/schema";
import { ALL_PERMISSIONS, type Permission } from "./permissions";
import { ForbiddenError, UnauthenticatedError } from "../errors";

/**
 * Quem está agindo. Toda operação de domínio recebe um Actor; o Jarvis e as automações
 * agem sempre "em nome de" um usuário e herdam somente as permissões dele.
 */
export type Actor = {
  type: "user" | "jarvis" | "automation" | "system";
  userId: string | null;
  name: string;
  roleKey: string | null;
  departmentId: string | null;
  permissions: ReadonlySet<Permission>;
  agentKey?: string;
  ip?: string | null;
};

export function can(actor: Actor, perm: Permission): boolean {
  return actor.permissions.has(perm);
}

export function assertCan(actor: Actor, perm: Permission, message?: string): void {
  if (!can(actor, perm)) throw new ForbiddenError(message ?? `Permissão necessária: ${perm}`);
}

export async function loadEffectivePermissions(tx: Tx, userId: string): Promise<{ permissions: Set<Permission>; user: typeof users.$inferSelect; roleKey: string }> {
  const [row] = await tx.select({ user: users, roleKey: roles.key }).from(users).innerJoin(roles, eq(roles.id, users.roleId)).where(eq(users.id, userId));
  if (!row) throw new UnauthenticatedError();
  const perms = new Set<Permission>();
  const valid = new Set<string>(ALL_PERMISSIONS);
  const fromRole = await tx.select({ p: rolePermissions.permission }).from(rolePermissions).where(eq(rolePermissions.roleId, row.user.roleId));
  fromRole.forEach((r) => valid.has(r.p) && perms.add(r.p as Permission));
  if (row.user.departmentId) {
    const fromDept = await tx.select({ p: departmentPermissions.permission }).from(departmentPermissions).where(eq(departmentPermissions.departmentId, row.user.departmentId));
    fromDept.forEach((r) => valid.has(r.p) && perms.add(r.p as Permission));
  }
  const overrides = await tx.select().from(userPermissionOverrides).where(eq(userPermissionOverrides.userId, userId));
  overrides.filter((o) => o.effect === "grant").forEach((o) => valid.has(o.permission) && perms.add(o.permission as Permission));
  overrides.filter((o) => o.effect === "deny").forEach((o) => perms.delete(o.permission as Permission));
  return { permissions: perms, user: row.user, roleKey: row.roleKey };
}

export async function actorForUser(tx: Tx, userId: string, opts: { type?: Actor["type"]; agentKey?: string; ip?: string | null } = {}): Promise<Actor> {
  const { permissions, user, roleKey } = await loadEffectivePermissions(tx, userId);
  if (user.status !== "active") throw new UnauthenticatedError("Usuário desativado");
  return {
    type: opts.type ?? "user", userId: user.id, name: user.name, roleKey, departmentId: user.departmentId,
    permissions, agentKey: opts.agentKey, ip: opts.ip ?? null,
  };
}

/** Deriva um ator de IA a partir do usuário que iniciou a solicitação (mesmas permissões, nunca mais). */
export function asAgent(actor: Actor, agentKey: string): Actor {
  return { ...actor, type: "jarvis", agentKey };
}

/** Ator de sistema para automações: só lê dados e cria notificações; permissões explícitas e limitadas. */
export function automationActor(automationKey: string, permissions: Permission[]): Actor {
  return { type: "automation", userId: null, name: `Automação ${automationKey}`, roleKey: null, departmentId: null, permissions: new Set(permissions), agentKey: automationKey };
}
