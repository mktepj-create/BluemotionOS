import { and, eq, gt, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import type { Tx } from "../../db/client";
import { integrationConnections, oauthStates, users } from "../../db/schema";
import { decrypt, encrypt, randomToken } from "../../crypto";
import { AppError, ValidationError } from "../../errors";
import { audit } from "../../audit";
import type { Actor } from "../../auth/rbac";

/**
 * Microsoft Entra ID (OAuth 2.0 + PKCE, permissões delegadas por usuário).
 * Cada pessoa conecta a própria conta: o sistema age com as permissões dela, nunca com uma conta administrativa única.
 * Documentação: https://learn.microsoft.com/entra/identity-platform/v2-oauth2-auth-code-flow
 */
export const MS_CONNECT_SCOPES = [
  "openid", "profile", "email", "offline_access", "User.Read",
  "Mail.ReadWrite", "Mail.Send", "Calendars.ReadWrite", "Files.ReadWrite.All", "Sites.Read.All",
];
export const MS_LOGIN_SCOPES = ["openid", "profile", "email", "offline_access", "User.Read"];

export class IntegrationNotConfiguredError extends AppError {
  constructor(m: string) { super(m, "integration_not_configured", 503); }
}

export function msConfig() {
  const { MS_TENANT_ID: tenant, MS_CLIENT_ID: clientId, MS_CLIENT_SECRET: secret, MS_REDIRECT_URI: redirectUri } = process.env;
  if (!tenant || !clientId || !secret || !redirectUri) return null;
  return { tenant, clientId, secret, redirectUri, authority: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0` };
}
export const msConfigured = () => msConfig() !== null;

const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export async function startMicrosoftAuth(tx: Tx, purpose: "connect" | "login", userId: string | null) {
  const cfg = msConfig();
  if (!cfg) throw new IntegrationNotConfiguredError("Integração Microsoft 365 ainda não configurada (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET, MS_REDIRECT_URI).");
  const state = randomToken(24);
  const verifier = randomToken(48);
  await tx.delete(oauthStates).where(sql`${oauthStates.expiresAt} < now()`);
  await tx.insert(oauthStates).values({ state, provider: "microsoft", purpose, userId, codeVerifierEnc: encrypt(verifier), expiresAt: new Date(Date.now() + 10 * 60_000) });
  const params = new URLSearchParams({
    client_id: cfg.clientId, response_type: "code", redirect_uri: cfg.redirectUri, response_mode: "query",
    scope: (purpose === "login" ? MS_LOGIN_SCOPES : MS_CONNECT_SCOPES).join(" "), state,
    code_challenge: challengeOf(verifier), code_challenge_method: "S256", prompt: "select_account",
  });
  return `${cfg.authority}/authorize?${params.toString()}`;
}

type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number; scope?: string; id_token?: string };

async function tokenRequest(body: Record<string, string>, fetchImpl: typeof fetch = fetch): Promise<TokenResponse> {
  const cfg = msConfig()!;
  const res = await fetchImpl(`${cfg.authority}/token`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.secret, ...body }).toString(),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, string>;
  if (!res.ok) throw new AppError(`Microsoft recusou o token: ${json.error_description ?? json.error ?? res.status}`, "oauth_error", 400);
  return json as unknown as TokenResponse;
}

export async function handleMicrosoftCallback(tx: Tx, code: string, state: string, fetchImpl: typeof fetch = fetch) {
  const cfg = msConfig();
  if (!cfg) throw new IntegrationNotConfiguredError("Integração Microsoft 365 não configurada");
  const [st] = await tx.select().from(oauthStates).where(and(eq(oauthStates.state, state), gt(oauthStates.expiresAt, new Date())));
  if (!st) throw new ValidationError("Solicitação de autorização inválida ou expirada. Tente novamente.");
  await tx.delete(oauthStates).where(eq(oauthStates.state, state));
  const tokens = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: cfg.redirectUri, code_verifier: decrypt(st.codeVerifierEnc) }, fetchImpl);
  const meRes = await fetchImpl("https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName", { headers: { authorization: `Bearer ${tokens.access_token}` } });
  if (!meRes.ok) throw new AppError("Não foi possível ler o perfil da conta Microsoft", "oauth_error", 400);
  const me = (await meRes.json()) as { id: string; displayName: string; mail: string | null; userPrincipalName: string };
  const email = (me.mail ?? me.userPrincipalName).toLowerCase();

  let userId = st.userId;
  if (st.purpose === "login") {
    const [u] = await tx.select().from(users).where(sql`${users.entraObjectId} = ${me.id} or lower(${users.email}) = ${email}`);
    if (!u || u.status !== "active") throw new AppError("Esta conta Microsoft não está cadastrada no BLUEMOTION OS. Peça acesso ao administrador.", "not_registered", 403);
    if (u.entraObjectId && u.entraObjectId !== me.id) throw new AppError("Conta Microsoft diferente da vinculada a este usuário.", "mismatch", 403);
    if (!u.entraObjectId) await tx.update(users).set({ entraObjectId: me.id }).where(eq(users.id, u.id));
    userId = u.id;
  }
  if (!userId) throw new ValidationError("Usuário da autorização não identificado");
  const values = {
    provider: "microsoft", userId, accountEmail: email, externalId: me.id, tenantId: cfg.tenant, scopes: tokens.scope ?? null,
    accessTokenEnc: encrypt(tokens.access_token), refreshTokenEnc: tokens.refresh_token ? encrypt(tokens.refresh_token) : null,
    expiresAt: new Date(Date.now() + (tokens.expires_in - 60) * 1000), status: "active" as const, lastError: null, updatedAt: new Date(),
  };
  if (st.purpose === "connect" || !(await getConnection(tx, userId))) {
    await tx.insert(integrationConnections).values(values).onConflictDoUpdate({ target: [integrationConnections.provider, integrationConnections.userId], set: values });
  }
  await audit(tx, { type: "user", userId, name: email, roleKey: null, departmentId: null, permissions: new Set() }, `integration.microsoft.${st.purpose}`, { entityType: "user", entityId: userId, metadata: { account: email } });
  return { purpose: st.purpose, userId, email };
}

export async function getConnection(tx: Tx, userId: string) {
  const [c] = await tx.select().from(integrationConnections).where(and(eq(integrationConnections.provider, "microsoft"), eq(integrationConnections.userId, userId)));
  return c ?? null;
}

/** Token de acesso válido para o usuário (renova automaticamente com o refresh token). */
export async function getMicrosoftAccessToken(tx: Tx, userId: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  if (!msConfigured()) throw new IntegrationNotConfiguredError("Integração Microsoft 365 ainda não configurada no servidor.");
  const c = await getConnection(tx, userId);
  if (!c || c.status === "revoked" || !c.accessTokenEnc) throw new AppError("Sua conta Microsoft 365 não está conectada. Conecte em Configurações › Integrações.", "not_connected", 409);
  if (c.expiresAt && c.expiresAt.getTime() > Date.now() + 60_000) return decrypt(c.accessTokenEnc);
  if (!c.refreshTokenEnc) throw new AppError("A conexão Microsoft expirou. Conecte novamente.", "not_connected", 409);
  try {
    const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: decrypt(c.refreshTokenEnc), scope: MS_CONNECT_SCOPES.join(" ") }, fetchImpl);
    await tx.update(integrationConnections).set({
      accessTokenEnc: encrypt(t.access_token), refreshTokenEnc: t.refresh_token ? encrypt(t.refresh_token) : c.refreshTokenEnc,
      expiresAt: new Date(Date.now() + (t.expires_in - 60) * 1000), status: "active", lastError: null, updatedAt: new Date(),
    }).where(eq(integrationConnections.id, c.id));
    return t.access_token;
  } catch (e) {
    await tx.update(integrationConnections).set({ status: "error", lastError: (e as Error).message, updatedAt: new Date() }).where(eq(integrationConnections.id, c.id));
    throw new AppError("A conexão Microsoft precisa ser refeita (renovação recusada).", "not_connected", 409);
  }
}

export async function disconnectMicrosoft(tx: Tx, actor: Actor) {
  await tx.delete(integrationConnections).where(and(eq(integrationConnections.provider, "microsoft"), eq(integrationConnections.userId, actor.userId!)));
  await audit(tx, actor, "integration.microsoft.disconnect", { entityType: "user", entityId: actor.userId });
}
