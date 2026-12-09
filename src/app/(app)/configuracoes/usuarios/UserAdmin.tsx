"use client";
import { useActionState, useState, useTransition } from "react";
import { Copy } from "lucide-react";
import { Button, Field, FormMessage, Input, Select } from "@/components/ui";
import { SelectAction } from "@/components/forms";
import { createUserAction, resetLinkAction, setOverrideAction, updateUserAction } from "../actions";

type Opt = { key: string; name: string };

function LinkBox({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 rounded-[var(--radius-control)] border border-done/30 bg-done-soft p-3 text-sm">
      <p className="font-semibold">Link de definição de senha (válido por 1 hora, uso único)</p>
      <p className="mt-1 break-all font-mono text-[12px]">{link}</p>
      <Button type="button" variant="secondary" className="mt-2 h-8" onClick={() => { navigator.clipboard.writeText(link); setCopied(true); }}><Copy size={14} />{copied ? "Copiado" : "Copiar"}</Button>
      <p className="mt-2 text-xs text-ink-2">Envie à pessoa por um canal seguro (ex.: Teams ou WhatsApp direto). O sistema não guarda o link.</p>
    </div>
  );
}

export function NewUserForm({ roles, departments }: { roles: Opt[]; departments: { slug: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createUserAction, null);
  return (
    <form action={action} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome" error={state?.fieldErrors?.name}><Input name="name" required /></Field>
        <Field label="E-mail corporativo" error={state?.fieldErrors?.email}><Input name="email" type="email" required /></Field>
        <Field label="Perfil"><Select name="roleKey" defaultValue="colaborador">{roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</Select></Field>
        <Field label="Departamento"><Select name="departmentSlug" defaultValue=""><option value="">—</option>{departments.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</Select></Field>
        <Field label="Cargo" className="sm:col-span-2"><Input name="jobTitle" /></Field>
      </div>
      <p className="text-xs text-ink-3">Sem senha aqui: o sistema gera um link para a própria pessoa definir a senha.</p>
      <div className="flex items-center gap-3"><Button type="submit" disabled={pending}>{pending ? "Criando…" : "Criar usuário"}</Button><FormMessage state={state} /></div>
      {state?.ok && typeof state.data?.link === "string" && <LinkBox link={state.data.link} />}
    </form>
  );
}

export function UserRowControls({ id, roleKey, departmentSlug, status, roles, departments, isSelf }: {
  id: string; roleKey: string; departmentSlug: string | null; status: string; roles: Opt[]; departments: { slug: string; name: string }[]; isSelf: boolean;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cls = "h-8 rounded-[var(--radius-control)] border border-line-strong bg-panel px-2 text-[13px]";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SelectAction label="Perfil" value={roleKey} className={cls} options={roles.map((r) => ({ value: r.key, label: r.name }))} action={(v) => updateUserAction(id, { roleKey: v })} />
      <SelectAction label="Departamento" value={departmentSlug ?? ""} className={cls} options={[{ value: "", label: "Sem depto." }, ...departments.map((d) => ({ value: d.slug, label: d.name }))]} action={(v) => updateUserAction(id, { departmentSlug: v || null })} />
      {!isSelf && <SelectAction label="Situação" value={status} className={cls} options={[{ value: "active", label: "Ativo" }, { value: "disabled", label: "Desativado" }]} action={(v) => updateUserAction(id, { status: v as "active" | "disabled" })} />}
      <Button type="button" variant="ghost" className="h-8" disabled={pending} onClick={() => start(async () => { const r = await resetLinkAction(id); if (r?.ok) setLink(String(r.data?.link)); })}>Link de senha</Button>
      {link && <div className="basis-full"><LinkBox link={link} /></div>}
    </div>
  );
}

export function OverrideSelect({ userId, permission, value }: { userId: string; permission: string; value: "grant" | "deny" | "inherit" }) {
  return (
    <SelectAction label={`Exceção para ${permission}`} value={value} action={(v) => setOverrideAction(userId, permission, v)}
      options={[{ value: "inherit", label: "Herdar do perfil" }, { value: "grant", label: "Conceder" }, { value: "deny", label: "Negar" }]} />
  );
}
