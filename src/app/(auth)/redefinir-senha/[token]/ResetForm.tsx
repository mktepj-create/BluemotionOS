"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button, Field, Input, FormMessage } from "@/components/ui";
import { resetAction } from "./actions";

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetAction, null);
  if (state?.ok) return <div className="space-y-4"><FormMessage state={state} /><Link className="text-sm font-semibold text-motion" href="/login">Ir para o login</Link></div>;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <Field label="Nova senha"><Input name="password" type="password" autoComplete="new-password" required minLength={10} /></Field>
      <Field label="Repita a senha"><Input name="confirm" type="password" autoComplete="new-password" required minLength={10} /></Field>
      <FormMessage state={state} />
      <Button className="w-full" disabled={pending}>{pending ? "Salvando…" : "Salvar senha"}</Button>
    </form>
  );
}
