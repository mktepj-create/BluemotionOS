"use client";
import { ActionForm } from "@/components/forms";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { BUSINESS_LINES, PROJECT_STATUS } from "@/lib/format";
import { saveProjectAction } from "./actions";

type P = { id?: string; name?: string; companyId?: string; proposalId?: string | null; businessLine?: string; status?: string; description?: string | null;
  startDate?: string | null; dueDate?: string | null; ownerId?: string | null; memberIds?: string[] };

export function ProjectForm({ initial, companies, proposals, users, lockedCompanyName, lockedProposalLabel }: {
  initial?: P; companies: { id: string; name: string }[]; proposals: { id: string; label: string }[]; users: { id: string; name: string }[];
  lockedCompanyName?: string; lockedProposalLabel?: string;
}) {
  const v = initial ?? {};
  return (
    <ActionForm action={saveProjectAction} submitLabel={v.id ? "Salvar alterações" : "Criar projeto"}>
      {(e) => (
        <>
          {v.id && <input type="hidden" name="id" value={v.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome do projeto" error={e.name} className="sm:col-span-2"><Input name="name" defaultValue={v.name} required aria-invalid={!!e.name} /></Field>
            {lockedCompanyName || v.id ? (
              <Field label="Cliente"><input type="hidden" name="companyId" value={v.companyId} /><p className="flex h-10 items-center rounded-[var(--radius-control)] border border-line bg-canvas px-3 text-sm font-semibold">{lockedCompanyName}</p></Field>
            ) : (
              <Field label="Cliente" error={e.companyId}>
                <Select name="companyId" defaultValue={v.companyId ?? ""} required><option value="" disabled>Selecione…</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
              </Field>
            )}
            {!v.id && (lockedProposalLabel ? (
              <Field label="Proposta aceita" hint="O valor contratado vem dela."><input type="hidden" name="proposalId" value={v.proposalId ?? ""} /><p className="flex h-10 items-center rounded-[var(--radius-control)] border border-line bg-canvas px-3 text-sm">{lockedProposalLabel}</p></Field>
            ) : proposals.length > 0 ? (
              <Field label="Proposta aceita" error={e.proposalId} hint="Opcional. Projetos sem proposta não têm valor contratado.">
                <Select name="proposalId" defaultValue=""><option value="">— nenhuma —</option>{proposals.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select>
              </Field>
            ) : null)}
            <Field label="Frente"><Select name="businessLine" defaultValue={v.businessLine ?? "outros"}>{Object.entries(BUSINESS_LINES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Situação"><Select name="status" defaultValue={v.status ?? "planning"}>{Object.entries(PROJECT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Início" error={e.startDate}><Input name="startDate" type="date" defaultValue={v.startDate ?? ""} /></Field>
            <Field label="Entrega" error={e.dueDate}><Input name="dueDate" type="date" defaultValue={v.dueDate ?? ""} /></Field>
            <Field label="Responsável"><Select name="ownerId" defaultValue={v.ownerId ?? ""}><option value="">Eu mesmo</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
            <Field label="Escopo e observações" className="sm:col-span-2"><Textarea name="description" defaultValue={v.description ?? ""} /></Field>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-semibold text-ink-2">Equipe</legend>
            <div className="flex flex-wrap gap-2">
              {users.map((u) => (
                <label key={u.id} className="flex cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-panel px-3 py-1.5 text-sm has-[:checked]:border-motion has-[:checked]:bg-motion-soft">
                  <input type="checkbox" name="memberIds[]" value={u.id} defaultChecked={v.memberIds?.includes(u.id)} className="accent-[var(--color-motion)]" />{u.name}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
    </ActionForm>
  );
}
