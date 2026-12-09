import "server-only";
import { AppError, errorMessage } from "../errors";
import { logger } from "../logger";
import { requireActor } from "./session";
import type { Actor } from "../auth/rbac";

export type ActionState = { ok: boolean; message?: string; fieldErrors?: Record<string, string>; data?: Record<string, unknown> } | null;

/** Converte FormData em objeto simples (campos repetidos viram arrays quando terminam com []). */
export function formToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    if (k.endsWith("[]")) { const key = k.slice(0, -2); (out[key] ??= [] as unknown[]); (out[key] as unknown[]).push(v); }
    else out[k] = typeof v === "string" ? v : v;
  }
  return out;
}

/** Envolve uma ação de servidor: exige sessão, trata erros de negócio e devolve mensagem amigável. */
export async function runAction(fn: (actor: Actor) => Promise<ActionState | void>): Promise<ActionState> {
  try {
    const actor = await requireActor();
    const r = await fn(actor);
    return r ?? { ok: true };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    if (e && typeof e === "object" && "issues" in e) {
      const issues = (e as { issues: { path: (string | number)[]; message: string }[] }).issues;
      const fieldErrors: Record<string, string> = {};
      issues.forEach((i) => { fieldErrors[i.path.join(".")] ??= i.message; });
      return { ok: false, message: "Revise os campos destacados.", fieldErrors };
    }
    if (!(e instanceof AppError)) logger.error({ err: e }, "erro em ação");
    return { ok: false, message: errorMessage(e) };
  }
}
