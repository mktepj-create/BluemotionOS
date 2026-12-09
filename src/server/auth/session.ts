import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Tx } from "../db/client";
import { sessions, users, passwordResetTokens } from "../db/schema";
import { randomToken, sha256 } from "../crypto";
import { hashPassword, verifyPassword, validatePasswordStrength } from "./password";
import { audit } from "../audit";
import { ValidationError, NotFoundError } from "../errors";

export const SESSION_COOKIE = "bm_session";
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

const idleMs = () => Number(process.env.SESSION_IDLE_HOURS ?? 8) * 3600_000;
const maxMs = () => Number(process.env.SESSION_MAX_DAYS ?? 7) * 86400_000;

export type LoginResult =
  | { ok: true; token: string; userId: string; expiresAt: Date }
  | { ok: false; reason: "invalid" | "locked" | "disabled"; message: string };

// Hash fixo para igualar o tempo de resposta quando o e-mail não existe (evita enumeração de usuários).
let dummyHash: string | null = null;

export async function login(tx: Tx, email: string, password: string, meta: { ip?: string | null; userAgent?: string | null } = {}): Promise<LoginResult> {
  const normalized = email.trim().toLowerCase();
  const [user] = await tx.select().from(users).where(sql`lower(${users.email}) = ${normalized}`);
  const generic = { ok: false as const, reason: "invalid" as const, message: "E-mail ou senha incorretos" };
  if (!user || !user.passwordHash) {
    dummyHash ??= await hashPassword("senha-ficticia-para-tempo-constante-1");
    await verifyPassword(dummyHash, password);
    await audit(tx, null, "auth.login_failed", { metadata: { email: normalized, reason: "unknown_user", ip: meta.ip } });
    return generic;
  }
  if (user.status !== "active") {
    await audit(tx, null, "auth.login_failed", { entityType: "user", entityId: user.id, metadata: { reason: "disabled" } });
    return { ok: false, reason: "disabled", message: "Usuário desativado. Fale com o administrador." };
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return { ok: false, reason: "locked", message: "Acesso bloqueado temporariamente por excesso de tentativas. Tente em alguns minutos." };
  }
  const valid = await verifyPassword(user.passwordHash, password);
  if (!valid) {
    const failed = user.failedLoginCount + 1;
    const lock = failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null;
    await tx.update(users).set({ failedLoginCount: lock ? 0 : failed, lockedUntil: lock }).where(eq(users.id, user.id));
    await audit(tx, null, "auth.login_failed", { entityType: "user", entityId: user.id, metadata: { reason: "bad_password", locked: !!lock, ip: meta.ip } });
    return lock ? { ok: false, reason: "locked", message: "Acesso bloqueado por 15 minutos após várias tentativas incorretas." } : generic;
  }
  await tx.update(users).set({ failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, user.id));
  const s = await createSession(tx, user.id, meta);
  await audit(tx, { type: "user", userId: user.id, name: user.name, roleKey: null, departmentId: null, permissions: new Set(), ip: meta.ip }, "auth.login", { entityType: "user", entityId: user.id });
  return { ok: true, token: s.token, userId: user.id, expiresAt: s.expiresAt };
}

export async function createSession(tx: Tx, userId: string, meta: { ip?: string | null; userAgent?: string | null } = {}) {
  const token = randomToken(32);
  const now = Date.now();
  const expiresAt = new Date(now + idleMs());
  await tx.insert(sessions).values({
    id: sha256(token), userId, expiresAt, absoluteExpiresAt: new Date(now + maxMs()),
    ip: meta.ip ?? null, userAgent: meta.userAgent?.slice(0, 300) ?? null,
  });
  return { token, expiresAt };
}

/** Valida o token e renova a expiração por inatividade (sem passar do limite absoluto). */
export async function validateSession(tx: Tx, token: string | undefined | null) {
  if (!token || token.length > 200) return null;
  const id = sha256(token);
  const [row] = await tx.select({ s: sessions, u: users }).from(sessions).innerJoin(users, eq(users.id, sessions.userId)).where(eq(sessions.id, id));
  if (!row) return null;
  const now = new Date();
  if (row.s.expiresAt <= now || row.s.absoluteExpiresAt <= now || row.u.status !== "active") {
    await tx.delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  // Renova no máximo a cada minuto para não gravar no banco a cada requisição.
  if (now.getTime() - row.s.lastSeenAt.getTime() > 60_000) {
    const next = new Date(Math.min(now.getTime() + idleMs(), row.s.absoluteExpiresAt.getTime()));
    await tx.update(sessions).set({ lastSeenAt: now, expiresAt: next }).where(eq(sessions.id, id));
  }
  return { sessionId: id, userId: row.u.id, user: row.u };
}

export async function logout(tx: Tx, token: string | undefined | null) {
  if (!token) return;
  await tx.delete(sessions).where(eq(sessions.id, sha256(token)));
}

export async function revokeUserSessions(tx: Tx, userId: string) {
  await tx.delete(sessions).where(eq(sessions.userId, userId));
}

export async function purgeExpiredSessions(tx: Tx) {
  await tx.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}

/** Recuperação de acesso: o administrador gera um link de uso único válido por 1 hora. */
export async function createPasswordResetToken(tx: Tx, userId: string, createdBy: string | null) {
  const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId));
  if (!u) throw new NotFoundError("Usuário não encontrado");
  const token = randomToken(32);
  await tx.insert(passwordResetTokens).values({ tokenHash: sha256(token), userId, createdBy, expiresAt: new Date(Date.now() + 3600_000) });
  return token;
}

export async function resetPasswordWithToken(tx: Tx, token: string, newPassword: string) {
  const weak = validatePasswordStrength(newPassword);
  if (weak) throw new ValidationError(weak);
  const [row] = await tx.select().from(passwordResetTokens)
    .where(and(eq(passwordResetTokens.tokenHash, sha256(token)), gt(passwordResetTokens.expiresAt, new Date())));
  if (!row || row.usedAt) throw new ValidationError("Link inválido ou expirado");
  await tx.update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.tokenHash, row.tokenHash));
  await tx.update(users).set({ passwordHash: await hashPassword(newPassword), passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null }).where(eq(users.id, row.userId));
  await revokeUserSessions(tx, row.userId);
  await audit(tx, null, "auth.password_reset", { entityType: "user", entityId: row.userId });
  return row.userId;
}
