"use client";
import { useActionState } from "react";
import { Button, Field, Input, FormMessage } from "@/components/ui";
import { loginAction } from "./actions";

export function LoginForm({ next, msEnabled }: { next?: string; msEnabled: boolean }) {
  const [state, action, pending] = useActionState(loginAction, null);
  return (
    <div className="space-y-5">
      <form action={action} className="space-y-4">
        <input type="hidden" name="next" value={next ?? "/"} />
        <Field label="E-mail"><Input name="email" type="email" autoComplete="username" required autoFocus /></Field>
        <Field label="Senha"><Input name="password" type="password" autoComplete="current-password" required /></Field>
        <FormMessage state={state} />
        <Button type="submit" className="w-full h-10" disabled={pending}>{pending ? "Entrando…" : "Entrar"}</Button>
      </form>
      {msEnabled && (
        <a href="/api/auth/microsoft" className="flex h-10 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-panel text-sm font-semibold hover:border-ink-3">
          <svg width="16" height="16" viewBox="0 0 21 21" aria-hidden="true"><rect width="10" height="10" fill="#F25022"/><rect x="11" width="10" height="10" fill="#7FBA00"/><rect y="11" width="10" height="10" fill="#00A4EF"/><rect x="11" y="11" width="10" height="10" fill="#FFB900"/></svg>
          Entrar com Microsoft 365
        </a>
      )}
    </div>
  );
}
