import { describe, expect, it, beforeAll, afterAll, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { integrationConnections } from "@/server/db/schema";
import { startMicrosoftAuth, handleMicrosoftCallback, getMicrosoftAccessToken } from "@/server/integrations/microsoft/oauth";
import { makeUser } from "../helpers";

/**
 * Fluxo OAuth do Microsoft Entra ID com respostas simuladas do servidor de identidade.
 * IMPORTANTE: isto valida a lógica (PKCE, state, criptografia, renovação). A comunicação real
 * com o tenant da Bluemotion continua PENDENTE até o registro do aplicativo no Entra ID.
 */
describe("Microsoft Entra ID — OAuth (lógica)", () => {
  beforeAll(() => { Object.assign(process.env, { MS_TENANT_ID: "tenant-teste", MS_CLIENT_ID: "client-teste", MS_CLIENT_SECRET: "segredo", MS_REDIRECT_URI: "http://localhost:3000/api/integrations/microsoft/callback" }); });
  afterAll(() => { for (const k of ["MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "MS_REDIRECT_URI"]) delete process.env[k]; });

  it("gera URL com PKCE S256 e state; troca código; guarda tokens criptografados; renova token expirado", async () => {
    const db = getDb();
    const user = await makeUser("comercial");
    const url = new URL(await startMicrosoftAuth(db, "connect", user.userId!));
    expect(url.origin + url.pathname).toBe("https://login.microsoftonline.com/tenant-teste/oauth2/v2.0/authorize");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("scope")).toContain("Mail.Send");
    const state = url.searchParams.get("state")!;

    const fetchMock = vi.fn(async (u: string, init?: RequestInit) => {
      if (u.endsWith("/token")) {
        const body = new URLSearchParams(String(init!.body));
        if (body.get("grant_type") === "authorization_code") {
          expect(body.get("code_verifier")).toBeTruthy();
          return new Response(JSON.stringify({ access_token: "AT1", refresh_token: "RT1", expires_in: 3600, scope: "Mail.Read" }), { status: 200 });
        }
        expect(body.get("refresh_token")).toBe("RT1");
        return new Response(JSON.stringify({ access_token: "AT2", refresh_token: "RT2", expires_in: 3600 }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: "oid-1", displayName: "Teste", mail: "teste@bluemotion.test", userPrincipalName: "teste@bluemotion.test" }), { status: 200 });
    });
    const r = await handleMicrosoftCallback(db, "codigo", state, fetchMock as never);
    expect(r.purpose).toBe("connect");
    await expect(handleMicrosoftCallback(db, "codigo", state, fetchMock as never)).rejects.toThrow(/inválida ou expirada/);
    const [conn] = await db.select().from(integrationConnections).where(eq(integrationConnections.userId, user.userId!));
    expect(conn.accessTokenEnc).not.toContain("AT1");
    expect(await getMicrosoftAccessToken(db, user.userId!, fetchMock as never)).toBe("AT1");
    await db.update(integrationConnections).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(integrationConnections.id, conn.id));
    expect(await getMicrosoftAccessToken(db, user.userId!, fetchMock as never)).toBe("AT2");
  });

  it("login com Microsoft só funciona para usuários já cadastrados", async () => {
    const db = getDb();
    const url = new URL(await startMicrosoftAuth(db, "login", null));
    const f = vi.fn(async (u: string) => u.endsWith("/token")
      ? new Response(JSON.stringify({ access_token: "A", expires_in: 3600 }), { status: 200 })
      : new Response(JSON.stringify({ id: "oid-x", mail: "desconhecido@fora.test", userPrincipalName: "desconhecido@fora.test" }), { status: 200 }));
    await expect(handleMicrosoftCallback(db, "c", url.searchParams.get("state")!, f as never)).rejects.toThrow(/não está cadastrada/);
  });
});
