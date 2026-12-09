import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { login, validateSession, logout, createPasswordResetToken, resetPasswordWithToken } from "@/server/auth/session";
import { sessions, users, auditLog } from "@/server/db/schema";
import { makeUser } from "../helpers";

describe("autenticação", () => {
  it("entra com senha correta, cria sessão e registra auditoria", async () => {
    const db = getDb();
    const a = await makeUser("comercial", { password: "SenhaForte123" });
    const [u] = await db.select().from(users).where(eq(users.id, a.userId!));
    const r = await login(db, u.email.toUpperCase(), "SenhaForte123", { ip: "1.2.3.4" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = await validateSession(db, r.token);
    expect(s?.userId).toBe(a.userId);
    // O token nunca é guardado em texto puro
    const rows = await db.select().from(sessions).where(eq(sessions.userId, a.userId!));
    expect(rows.every((x) => x.id !== r.token)).toBe(true);
    const logs = await db.select().from(auditLog).where(eq(auditLog.actorUserId, a.userId!));
    expect(logs.some((l) => l.action === "auth.login")).toBe(true);
    await logout(db, r.token);
    expect(await validateSession(db, r.token)).toBeNull();
  });

  it("recusa senha errada com mensagem genérica e bloqueia após 5 tentativas", async () => {
    const db = getDb();
    const a = await makeUser("colaborador");
    const [u] = await db.select().from(users).where(eq(users.id, a.userId!));
    for (let i = 0; i < 4; i++) {
      const r = await login(db, u.email, "errada-123456");
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe("invalid");
    }
    const fifth = await login(db, u.email, "errada-123456");
    expect(!fifth.ok && fifth.reason).toBe("locked");
    const correctButLocked = await login(db, u.email, "SenhaForte123");
    expect(!correctButLocked.ok && correctButLocked.reason).toBe("locked");
    const unknown = await login(db, "ninguem@teste.local", "qualquer-123");
    expect(!unknown.ok && unknown.message).toBe("E-mail ou senha incorretos");
  });

  it("expira sessão vencida e rejeita usuário desativado", async () => {
    const db = getDb();
    const a = await makeUser("marketing");
    const [u] = await db.select().from(users).where(eq(users.id, a.userId!));
    const r = await login(db, u.email, "SenhaForte123");
    if (!r.ok) throw new Error("login falhou");
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, u.id));
    expect(await validateSession(db, r.token)).toBeNull();
    const r2 = await login(db, u.email, "SenhaForte123");
    if (!r2.ok) throw new Error("login falhou");
    await db.update(users).set({ status: "disabled" }).where(eq(users.id, u.id));
    expect(await validateSession(db, r2.token)).toBeNull();
    const r3 = await login(db, u.email, "SenhaForte123");
    expect(!r3.ok && r3.reason).toBe("disabled");
  });

  it("recupera acesso com link de uso único e derruba sessões antigas", async () => {
    const db = getDb();
    const a = await makeUser("eventos");
    const [u] = await db.select().from(users).where(eq(users.id, a.userId!));
    const old = await login(db, u.email, "SenhaForte123");
    const token = await createPasswordResetToken(db, u.id, null);
    await expect(resetPasswordWithToken(db, token, "curta")).rejects.toThrow(/pelo menos/);
    await resetPasswordWithToken(db, token, "NovaSenha2026");
    await expect(resetPasswordWithToken(db, token, "OutraSenha2026")).rejects.toThrow(/inválido ou expirado/);
    if (old.ok) expect(await validateSession(db, old.token)).toBeNull();
    expect((await login(db, u.email, "NovaSenha2026")).ok).toBe(true);
  });
});
