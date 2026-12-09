"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/forms";
import { Button, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { computeTotals, groupBySection } from "@/lib/proposal-totals";
import { BUSINESS_LINES, formatBRL, formatPercent, parseBRLToCents } from "@/lib/format";
import { saveProposalAction } from "./actions";

type Service = { id: string; code: string; name: string; unit: string; businessLine: string; description: string | null; defaultPriceCents: number | null; defaultCostCents: number | null };
type Row = { key: number; serviceId: string; section: string; description: string; quantity: string; unit: string; unitPrice: string; unitCost: string; discount: string };
export type ProposalInitial = {
  id?: string; title?: string; introduction?: string | null; validUntil?: string | null; deliveryTerms?: string | null; paymentTerms?: string | null; notes?: string | null;
  discountCents?: number; contactId?: string | null; opportunityId?: string | null;
  items?: { serviceId: string | null; section?: string | null; unit?: string | null; description: string; quantity: string | number; unitPriceCents: number; unitCostCents: number | null; discountCents: number }[];
};

const toBRL = (c: number | null | undefined) => (c === null || c === undefined ? "" : (c / 100).toFixed(2).replace(".", ","));
let seq = 1;

export function ProposalEditor({ companyId, contacts, opportunities, services, canSeeCosts, initial }: {
  companyId: string; contacts: { id: string; name: string }[]; opportunities: { id: string; title: string }[]; services: Service[]; canSeeCosts: boolean; initial?: ProposalInitial;
}) {
  const v = initial ?? {};
  const [rows, setRows] = useState<Row[]>(() => (v.items?.length ? v.items : [{ serviceId: null, description: "", quantity: 1, unitPriceCents: NaN, unitCostCents: null, discountCents: 0 }]).map((i) => ({
    key: seq++, serviceId: i.serviceId ?? "", section: i.section ?? "", unit: i.unit ?? "", description: i.description, quantity: String(i.quantity),
    unitPrice: Number.isNaN(i.unitPriceCents) ? "" : toBRL(i.unitPriceCents), unitCost: toBRL(i.unitCostCents), discount: i.discountCents ? toBRL(i.discountCents) : "",
  })));
  const [discount, setDiscount] = useState(v.discountCents ? toBRL(v.discountCents) : "");
  const set = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const parsed = rows.map((r) => ({
    serviceId: r.serviceId || null, section: r.section.trim() || null, unit: r.unit.trim() || null, description: r.description.trim(), quantity: Number(r.quantity.replace(",", ".")) || 0,
    unitPriceCents: parseBRLToCents(r.unitPrice), unitCostCents: canSeeCosts ? parseBRLToCents(r.unitCost) : null, discountCents: parseBRLToCents(r.discount) ?? 0,
  }));
  const totals = useMemo(() => computeTotals(parsed.map((p) => ({ ...p, unitPriceCents: p.unitPriceCents ?? 0 })), parseBRLToCents(discount) ?? 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(parsed), discount]);
  const sections = [...new Set(rows.map((r) => r.section.trim()).filter(Boolean))];
  const groups = groupBySection(parsed, totals.lines.map((l) => l.total));
  const byLine = useMemo(() => Object.entries(services.reduce<Record<string, Service[]>>((acc, s) => { (acc[s.businessLine] ??= []).push(s); return acc; }, {})), [services]);

  return (
    <ActionForm action={saveProposalAction} submitLabel={v.id ? "Salvar rascunho" : "Criar proposta (rascunho)"} className="space-y-6">
      {(e) => (
        <>
          {v.id && <input type="hidden" name="id" value={v.id} />}
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="items" value={JSON.stringify(parsed)} />
          <input type="hidden" name="discountCents" value={discount} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Título da proposta" error={e.title} className="sm:col-span-2"><Input name="title" defaultValue={v.title} required aria-invalid={!!e.title} placeholder="Ex.: Cobertura audiovisual e estrutura — Convenção 2027" /></Field>
            {opportunities.length > 0 && (
              <Field label="Oportunidade">
                <Select name="opportunityId" defaultValue={v.opportunityId ?? ""}><option value="">— sem vínculo —</option>{opportunities.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</Select>
              </Field>
            )}
            {contacts.length > 0 && (
              <Field label="A/C (contato)">
                <Select name="contactId" defaultValue={v.contactId ?? ""}><option value="">—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
              </Field>
            )}
            <Field label="Apresentação" className="sm:col-span-2" hint="Aparece no PDF, antes dos itens."><Textarea name="introduction" defaultValue={v.introduction ?? ""} className="min-h-20" /></Field>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[15px] font-semibold">Itens</h3>
              {e.items && <p className="text-sm font-medium text-rec">{e.items}</p>}
            </div>
            <div className="space-y-3">
              {rows.map((r, idx) => {
                const line = totals.lines[idx];
                const err = (f: string) => e[`items.${idx}.${f}`];
                return (
                  <div key={r.key} className="rounded-[var(--radius-control)] border border-line bg-canvas/50 p-3">
                    <div className="grid gap-3 md:grid-cols-[minmax(0,200px)_minmax(0,220px)_minmax(0,1fr)]">
                      <Field label="Do catálogo">
                        <Select value={r.serviceId} onChange={(ev) => {
                          const s = services.find((x) => x.id === ev.target.value);
                          set(r.key, s ? { serviceId: s.id, description: r.description || [s.name, s.description].filter(Boolean).join(" — "), unit: r.unit || s.unit, unitPrice: r.unitPrice || toBRL(s.defaultPriceCents), unitCost: r.unitCost || toBRL(s.defaultCostCents) } : { serviceId: "" });
                        }}>
                          <option value="">Item livre</option>
                          {byLine.map(([lineKey, list]) => <optgroup key={lineKey} label={BUSINESS_LINES[lineKey]}>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
                        </Select>
                      </Field>
                      <Field label="Seção" hint="Ex.: Loja 01 — Som e iluminação"><Input value={r.section} list="secoes-proposta" onChange={(ev) => set(r.key, { section: ev.target.value })} /></Field>
                      <Field label="Descrição" error={err("description")}><Input value={r.description} onChange={(ev) => set(r.key, { description: ev.target.value })} aria-invalid={!!err("description")} /></Field>
                    </div>
                    <div className={cx("mt-3 grid gap-3", canSeeCosts ? "grid-cols-2 sm:grid-cols-6" : "grid-cols-2 sm:grid-cols-5")}>
                      <Field label="Qtd." error={err("quantity")}><Input value={r.quantity} inputMode="decimal" onChange={(ev) => set(r.key, { quantity: ev.target.value })} /></Field>
                      <Field label="Unid."><Input value={r.unit} placeholder="un." list="unidades-proposta" onChange={(ev) => set(r.key, { unit: ev.target.value })} /></Field>
                      <Field label="Valor unit. (R$)" error={err("unitPriceCents")}><Input value={r.unitPrice} inputMode="decimal" placeholder="0,00" onChange={(ev) => set(r.key, { unitPrice: ev.target.value })} aria-invalid={!!err("unitPriceCents")} /></Field>
                      {canSeeCosts && <Field label="Custo unit. (R$)" hint="Interno"><Input value={r.unitCost} inputMode="decimal" placeholder="—" onChange={(ev) => set(r.key, { unitCost: ev.target.value })} /></Field>}
                      <Field label="Desconto (R$)"><Input value={r.discount} inputMode="decimal" placeholder="0,00" onChange={(ev) => set(r.key, { discount: ev.target.value })} /></Field>
                      <div className="flex items-end justify-between gap-2">
                        <div><p className="text-xs font-semibold text-ink-3">Total</p><p className="h-10 pt-2 text-sm font-semibold tabular">{formatBRL(line?.total ?? 0)}</p></div>
                        {rows.length > 1 && <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="mb-2 rounded p-1.5 text-ink-3 hover:bg-rec-soft hover:text-rec" aria-label="Remover item"><Trash2 size={16} /></button>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <datalist id="secoes-proposta">{sections.map((x) => <option key={x} value={x} />)}</datalist>
            <datalist id="unidades-proposta">{["un.", "kit", "prof.", "diária", "hora", "pacote", "estrutura", "mês", "m²"].map((x) => <option key={x} value={x} />)}</datalist>
            <Button type="button" variant="ghost" className="mt-2" onClick={() => setRows((rs) => [...rs, { key: seq++, serviceId: "", section: rs[rs.length - 1]?.section ?? "", unit: "", description: "", quantity: "1", unitPrice: "", unitCost: "", discount: "" }])}><Plus size={15} />Adicionar item</Button>
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Validade" hint="Padrão: 15 dias"><Input name="validUntil" type="date" defaultValue={v.validUntil ?? ""} /></Field>
              <Field label="Desconto geral (R$)"><Input value={discount} onChange={(ev) => setDiscount(ev.target.value)} inputMode="decimal" placeholder="0,00" /></Field>
              <Field label="Prazo e entrega" className="sm:col-span-2"><Textarea name="deliveryTerms" defaultValue={v.deliveryTerms ?? ""} className="min-h-16" /></Field>
              <Field label="Condições de pagamento" className="sm:col-span-2"><Textarea name="paymentTerms" defaultValue={v.paymentTerms ?? ""} className="min-h-16" /></Field>
              <Field label="Observações" className="sm:col-span-2"><Textarea name="notes" defaultValue={v.notes ?? ""} className="min-h-16" /></Field>
            </div>
            <aside className="h-fit rounded-[var(--radius-panel)] bg-studio p-5 text-white">
              {groups.length > 1 && (
                <ul className="mb-3 space-y-1 border-b border-studio-3 pb-3 text-[13px]">
                  {groups.map((g) => <li key={g.section ?? "-"} className="flex justify-between gap-3"><span className="truncate text-studio-ink">{g.section ?? "Sem seção"}</span><span className="tabular">{formatBRL(g.subtotalCents)}</span></li>)}
                </ul>
              )}
              <p className="text-[13px] text-studio-ink">Subtotal</p><p className="tabular">{formatBRL(totals.subtotalCents)}</p>
              {totals.discountCents > 0 && <><p className="mt-2 text-[13px] text-studio-ink">Desconto geral</p><p className="tabular">− {formatBRL(totals.discountCents)}</p></>}
              <p className="mt-3 text-[13px] text-studio-ink">Total para o cliente</p>
              <p className="font-display text-[26px] font-semibold tabular">{formatBRL(totals.totalCents)}</p>
              {canSeeCosts && (
                <div className="mt-4 border-t border-studio-3 pt-4 text-sm">
                  <p className="text-[13px] text-studio-ink">Custo estimado · margem</p>
                  {totals.costIsComplete
                    ? <p className={cx("font-semibold tabular", (totals.marginPct ?? 0) < 20 ? "text-[#FFB4B6]" : "text-[#9FE3C3]")}>{formatBRL(totals.costCents)} · {formatPercent(totals.marginPct)}</p>
                    : <p className="text-studio-ink">Informe o custo de todos os itens para ver a margem.</p>}
                  <p className="mt-2 text-[12px] text-studio-ink">Custos e margem nunca aparecem no PDF do cliente.</p>
                </div>
              )}
            </aside>
          </div>
        </>
      )}
    </ActionForm>
  );
}
