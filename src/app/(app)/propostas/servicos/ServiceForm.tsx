"use client";
import { ActionForm } from "@/components/forms";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { BUSINESS_LINES } from "@/lib/format";
import { saveServiceAction } from "../actions";

type S = { id: string; code: string; name: string; businessLine: string; unit: string; description: string | null; defaultPriceCents: number | null; defaultCostCents: number | null; isActive: boolean };
const brl = (c: number | null | undefined) => (c === null || c === undefined ? "" : (c / 100).toFixed(2).replace(".", ","));

export function ServiceForm({ initial, canSeeCosts }: { initial?: S; canSeeCosts: boolean }) {
  const v = initial;
  return (
    <ActionForm action={saveServiceAction} submitLabel={v ? "Salvar" : "Cadastrar serviço"} resetOnSuccess={!v}>
      {(e) => (
        <>
          {v && <input type="hidden" name="id" value={v.id} />}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Código" error={e.code} hint="Ex.: AV-COBERTURA"><Input name="code" defaultValue={v?.code} required /></Field>
            <Field label="Frente"><Select name="businessLine" defaultValue={v?.businessLine ?? "marketing"}>{Object.entries(BUSINESS_LINES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          </div>
          <Field label="Nome" error={e.name}><Input name="name" defaultValue={v?.name} required /></Field>
          <Field label="Descrição"><Textarea name="description" defaultValue={v?.description ?? ""} className="min-h-16" /></Field>
          <div className={canSeeCosts ? "grid grid-cols-3 gap-3" : "grid grid-cols-2 gap-3"}>
            <Field label="Unidade" error={e.unit}><Input name="unit" defaultValue={v?.unit ?? "unidade"} /></Field>
            <Field label="Preço ref. (R$)" error={e.defaultPriceCents}><Input name="defaultPriceCents" defaultValue={brl(v?.defaultPriceCents)} inputMode="decimal" placeholder="a definir" /></Field>
            {canSeeCosts && <Field label="Custo ref. (R$)" error={e.defaultCostCents}><Input name="defaultCostCents" defaultValue={brl(v?.defaultCostCents)} inputMode="decimal" placeholder="—" /></Field>}
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isActive" defaultChecked={v?.isActive ?? true} className="h-4 w-4 accent-[var(--color-motion)]" />Ativo (aparece no editor de propostas)</label>
        </>
      )}
    </ActionForm>
  );
}
