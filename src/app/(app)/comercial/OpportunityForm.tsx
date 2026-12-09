"use client";
import { ActionForm } from "@/components/forms";
import { Field, Input, Select } from "@/components/ui";
import { BUSINESS_LINES } from "@/lib/format";
import { saveOpportunityAction } from "./actions";

type O = { id?: string; title?: string; companyId?: string; contactId?: string | null; ownerId?: string | null; source?: string | null; businessLines?: string[];
  estimatedValue?: string; probability?: number | null; expectedCloseDate?: string | null; nextAction?: string | null; nextActionDate?: string | null };

export function OpportunityForm({ initial, companies, contacts, users, stages, lockedCompanyName }: {
  initial?: O; companies: { id: string; name: string }[]; contacts: { id: string; name: string }[]; users: { id: string; name: string }[];
  stages?: { key: string; name: string }[]; lockedCompanyName?: string;
}) {
  const v = initial ?? {};
  return (
    <ActionForm action={saveOpportunityAction} submitLabel={v.id ? "Salvar alterações" : "Abrir oportunidade"}>
      {(e) => (
        <>
          {v.id && <input type="hidden" name="id" value={v.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="O que o cliente quer" error={e.title} className="sm:col-span-2"><Input name="title" defaultValue={v.title} required aria-invalid={!!e.title} placeholder="Ex.: cobertura audiovisual e painel de LED para convenção" /></Field>
            {!v.id && lockedCompanyName ? (
              <Field label="Cliente / lead"><input type="hidden" name="companyId" value={v.companyId} /><p className="flex h-10 items-center rounded-[var(--radius-control)] border border-line bg-canvas px-3 text-sm font-semibold">{lockedCompanyName}</p></Field>
            ) : !v.id ? (
              <Field label="Cliente / lead" error={e.companyId}>
                <Select name="companyId" defaultValue={v.companyId ?? ""} required aria-invalid={!!e.companyId}>
                  <option value="" disabled>Selecione…</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
            ) : <input type="hidden" name="companyId" value={v.companyId} />}
            {contacts.length > 0 && (
              <Field label="Contato">
                <Select name="contactId" defaultValue={v.contactId ?? ""}><option value="">—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
              </Field>
            )}
            {stages && (
              <Field label="Etapa inicial">
                <Select name="stageKey" defaultValue="lead">{stages.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</Select>
              </Field>
            )}
            <Field label="Responsável">
              <Select name="ownerId" defaultValue={v.ownerId ?? ""}><option value="">Eu mesmo</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>
            </Field>
            <Field label="Valor estimado (R$)" error={e.estimatedValueCents} hint="Previsão — não é valor contratado."><Input name="estimatedValueCents" defaultValue={v.estimatedValue} inputMode="decimal" placeholder="0,00" /></Field>
            <Field label="Probabilidade (%)" error={e.probability} hint="Vazio = padrão da etapa."><Input name="probability" type="number" min={0} max={100} defaultValue={v.probability ?? ""} /></Field>
            <Field label="Previsão de fechamento" error={e.expectedCloseDate}><Input name="expectedCloseDate" type="date" defaultValue={v.expectedCloseDate ?? ""} /></Field>
            <Field label="Origem"><Input name="source" defaultValue={v.source ?? ""} placeholder="Indicação, Instagram, site…" /></Field>
            <Field label="Próxima ação" error={e.nextAction}><Input name="nextAction" defaultValue={v.nextAction ?? ""} placeholder="Ex.: ligar para agendar briefing" /></Field>
            <Field label="Data da próxima ação" error={e.nextActionDate}><Input name="nextActionDate" type="date" defaultValue={v.nextActionDate ?? ""} /></Field>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-semibold text-ink-2">Frentes envolvidas</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(BUSINESS_LINES).map(([k, label]) => (
                <label key={k} className="flex cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-panel px-3 py-1.5 text-sm has-[:checked]:border-motion has-[:checked]:bg-motion-soft">
                  <input type="checkbox" name="businessLines[]" value={k} defaultChecked={v.businessLines?.includes(k)} className="accent-[var(--color-motion)]" />{label}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
    </ActionForm>
  );
}
