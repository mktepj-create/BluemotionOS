import { z } from "zod";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Tx } from "../db/client";
import { departments, rolePermissions, roles, userPermissionOverrides, users, departmentPermissions } from "../db/schema";
import { assertCan, type Actor } from "../auth/rbac";
import { audit } from "../audit";
import { hashPassword, validatePasswordStrength } from "../auth/password";
import { createPasswordResetToken, revokeUserSessions } from "../auth/session";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { ALL_PERMISSIONS, type Permission } from "../auth/permissions";

export const userInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido"),
  roleKey: z.string().min(2),
  departmentSlug: z.preprocess((v) => (v === "" ? null : v), z.string().nullish()),
  jobTitle: z.preprocess((v) => (v === "" ? null : v), z.string().max(120).nullish()),
  password: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
});

async function roleId(tx: Tx, key: string) {
  const [r] = await tx.select().from(roles).where(eq(roles.key, key));
  if (!r) throw new ValidationError(`Perfil "${key}" não existe`);
  return r.id;
}
async function deptId(tx: Tx, slug?: string | null) {
  if (!slug) return null;
  const [d] = await tx.select().from(departments).where(eq(departments.slug, slug));
  if (!d) throw new ValidationError(`Departamento "${slug}" não existe`);
  return d.id;
}

/** Cria usuário. Sem senha, gera link de definição de senha (uso único, 1h). */
export async function createUser(tx: Tx, actor: Actor | null, raw: z.input<typeof userInput>) {
  if (actor) assertCan(actor, "users.manage");
  const input = userInput.parse(raw);
  const [dup] = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${input.email}`);
  if (dup) throw new ConflictError("Já existe um usuário com este e-mail");
  if (input.password) { const weak = validatePasswordStrength(input.password); if (weak) throw new ValidationError(weak); }
  const [row] = await tx.insert(users).values({
    name: input.name, email: input.email, roleId: await roleId(tx, input.roleKey), departmentId: await deptId(tx, input.departmentSlug),
    jobTitle: input.jobTitle ?? null, passwordHash: input.password ? await hashPassword(input.password) : null, passwordChangedAt: input.password ? new Date() : null,
  }).returning();
  await audit(tx, actor, "user.create", { entityType: "user", entityId: row.id, after: { ...row, roleKey: input.roleKey } });
  const setupToken = input.password ? null : await createPasswordResetToken(tx, row.id, actor?.userId ?? null);
  return { user: row, setupToken };
}

export async function updateUser(tx: Tx, actor: Actor, id: string, raw: { name?: string; roleKey?: string; departmentSlug?: string | null; jobTitle?: string | null; status?: "active" | "disabled" }) {
  assertCan(actor, "users.manage");
  const [before] = await tx.select().from(users).where(eq(users.id, id));
  if (!before) throw new NotFoundError("Usuário não encontrado");
  if (id === actor.userId && (raw.status === "disabled" || (raw.roleKey && raw.roleKey !== "admin"))) throw new ValidationError("Você não pode desativar nem rebaixar o próprio acesso");
  const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (raw.name) patch.name = raw.name.trim();
  if (raw.roleKey) patch.roleId = await roleId(tx, raw.roleKey);
  if (raw.departmentSlug !== undefined) patch.departmentId = await deptId(tx, raw.departmentSlug);
  if (raw.jobTitle !== undefined) patch.jobTitle = raw.jobTitle;
  if (raw.status) patch.status = raw.status;
  const [row] = await tx.update(users).set(patch).where(eq(users.id, id)).returning();
  if (raw.status === "disabled" || raw.roleKey) await revokeUserSessions(tx, id);
  await audit(tx, actor, "user.update", { entityType: "user", entityId: id, before, after: row });
  return row;
}

export async function setPermissionOverride(tx: Tx, actor: Actor, userId: string, permission: string, effect: "grant" | "deny" | "inherit") {
  assertCan(actor, "users.manage");
  if (!ALL_PERMISSIONS.includes(permission as Permission)) throw new ValidationError("Permissão desconhecida");
  if (userId === actor.userId && permission === "users.manage" && effect === "deny") throw new ValidationError("Você não pode remover a própria administração");
  await tx.delete(userPermissionOverrides).where(and(eq(userPermissionOverrides.userId, userId), eq(userPermissionOverrides.permission, permission)));
  if (effect !== "inherit") await tx.insert(userPermissionOverrides).values({ userId, permission, effect });
  await revokeUserSessions(tx, userId);
  await audit(tx, actor, "user.permission_override", { entityType: "user", entityId: userId, after: { permission, effect } });
}

export async function setRolePermissions(tx: Tx, actor: Actor, roleKey: string, permissions: string[]) {
  assertCan(actor, "users.manage");
  if (roleKey === "admin") throw new ValidationError("O perfil Administrador sempre tem acesso total");
  const id = await roleId(tx, roleKey);
  const valid = permissions.filter((p) => ALL_PERMISSIONS.includes(p as Permission));
  const before = await tx.select({ p: rolePermissions.permission }).from(rolePermissions).where(eq(rolePermissions.roleId, id));
  await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, id));
  if (valid.length) await tx.insert(rolePermissions).values(valid.map((permission) => ({ roleId: id, permission })));
  await audit(tx, actor, "role.permissions_update", { entityType: "role", entityId: id, before: before.map((b) => b.p), after: valid });
}

export async function setDepartmentPermissions(tx: Tx, actor: Actor, slug: string, permissions: string[]) {
  assertCan(actor, "users.manage");
  const id = await deptId(tx, slug);
  if (!id) throw new ValidationError("Departamento inválido");
  const valid = permissions.filter((p) => ALL_PERMISSIONS.includes(p as Permission));
  await tx.delete(departmentPermissions).where(eq(departmentPermissions.departmentId, id));
  if (valid.length) await tx.insert(departmentPermissions).values(valid.map((permission) => ({ departmentId: id, permission })));
  await audit(tx, actor, "department.permissions_update", { entityType: "department", entityId: id, after: valid });
}

export async function listUsers(tx: Tx) {
  return tx.select({ id: users.id, name: users.name, email: users.email, status: users.status, jobTitle: users.jobTitle, roleKey: roles.key, roleName: roles.name,
    departmentSlug: departments.slug, departmentName: departments.name, lastLoginAt: users.lastLoginAt, hasPassword: sql<boolean>`${users.passwordHash} is not null`, entraLinked: sql<boolean>`${users.entraObjectId} is not null` })
    .from(users).innerJoin(roles, eq(roles.id, users.roleId)).leftJoin(departments, eq(departments.id, users.departmentId)).orderBy(asc(users.name));
}

/** Lista enxuta para seletores (responsável, equipe). */
export async function listActiveUsersLite(tx: Tx) {
  return tx.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.status, "active")).orderBy(asc(users.name));
}

export async function listRoles(tx: Tx) {
  const rs = await tx.select().from(roles).orderBy(asc(roles.name));
  const perms = await tx.select().from(rolePermissions);
  return rs.map((r) => ({ ...r, permissions: perms.filter((p) => p.roleId === r.id).map((p) => p.permission) }));
}

export async function listDepartments(tx: Tx) { return tx.select().from(departments).orderBy(asc(departments.name)); }

export async function getOverrides(tx: Tx, userId: string) {
  return tx.select().from(userPermissionOverrides).where(eq(userPermissionOverrides.userId, userId));
}
