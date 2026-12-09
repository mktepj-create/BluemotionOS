"use client";
import { ActionForm } from "@/components/forms";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { saveCompanyAction } from "./actions";

type C = { id?: string; name?: string; legalName?: string | null; cnpj?: string | null; segment?: string | null; website?: string | null; instagram?: string | null; phone?: string | null; email?: string | null; city?: string | null; state?: string | null; status?: string; isStrategic?: boolean; source?: string | null; ownerId?: string | null; notes?: string | null };

export function ClientForm({ initial, users }: { initial?: C; users: { id: string; name: string }[] }) {
  const v = initial ?? {};
  return (
    <ActionForm action={saveCompanyAction} submitLabel={v.id ? "Salvar alterações" : "Cadastrar cliente"}>
      {(e) => (
        <>
          {v.id && <input type="hidden" name="id" value={v.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome da empresa" error={e.name} className="sm:col-span-2"><Input name="name" defaultValue={v.name} required aria-invalid={!!e.name} /></Field>
            <Field label="Razão social" error={e.legalName}><Input name="legalName" defaultValue={v.legalName ?? ""} /></Field>
            <Field label="CNPJ" error={e.cnpj} hint="Opcional. Usado para evitar cadastros duplicados."><Input name="cnpj" defaultValue={v.cnpj ?? ""} inputMode="numeric" aria-invalid={!!e.cnpj} /></Field>
            <Field label="Situação">
              <Select name="status" defaultValue={v.status ?? "lead"}>
                <option value="lead">Lead</option><option value="client">Cliente</option><option value="inactive">Inativo</option><option value="lost">Perdido</option>
              </Select>
            </Field>
            <Field label="Responsável">
              <Select name="ownerId" defaultValue={v.ownerId ?? ""}>
                <option value="">Eu mesmo</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </Select>
            </Field>
            <Field label="Segmento" error={e.segment}><Input name="segment" defaultValue={v.segment ?? ""} placeholder="Ex.: varejo, saúde, automotivo" /></Field>
            <Field label="Origem do lead"><Input name="source" defaultValue={v.source ?? ""} placeholder="Indicação, Instagram, evento…" /></Field>
            <Field label="Cidade"><Input name="city" defaultValue={v.city ?? ""} /></Field>
            <Field label="UF" error={e.state}><Input name="state" defaultValue={v.state ?? ""} maxLength={2} /></Field>
            <Field label="Telefone"><Input name="phone" defaultValue={v.phone ?? ""} inputMode="tel" /></Field>
            <Field label="E-mail" error={e.email}><Input name="email" type="email" defaultValue={v.email ?? ""} aria-invalid={!!e.email} /></Field>
            <Field label="Site"><Input name="website" defaultValue={v.website ?? ""} /></Field>
            <Field label="Instagram"><Input name="instagram" defaultValue={v.instagram ?? ""} placeholder="@perfil" /></Field>
            <Field label="Observações" className="sm:col-span-2"><Textarea name="notes" defaultValue={v.notes ?? ""} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isStrategic" defaultChecked={v.isStrategic} className="h-4 w-4 accent-[var(--color-motion)]" /> Cliente estratégico (recebe acompanhamento prioritário)</label>
        </>
      )}
    </ActionForm>
  );
}
