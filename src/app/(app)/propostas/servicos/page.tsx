import Link from "next/link";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listServices } from "@/server/modules/proposals";
import { can } from "@/server/auth/rbac";
import { Badge, PageHeader, Panel, Table, td, th } from "@/components/ui";
import { BUSINESS_LINES, formatBRL } from "@/lib/format";
import { ServiceForm } from "./ServiceForm";

export const metadata = { title: "Catálogo de serviços" };

export default async function Services({ searchParams }: { searchParams: Promise<{ editar?: string }> }) {
  const actor = await requirePage("proposals.view");
  const { editar } = await searchParams;
  const rows = await listServices(getDb(), actor, { includeInactive: true });
  const manage = can(actor, "services.manage");
  const editing = rows.find((r) => r.id === editar);
  return (
    <>
      <PageHeader title="Catálogo de serviços" subtitle="Base para montar propostas. Preço e custo de referência são opcionais e nunca são preenchidos automaticamente." />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel padded={false}>
          {rows.length === 0 ? <p className="px-5 py-6 text-sm text-ink-2">Nenhum serviço cadastrado.</p> : (
            <Table>
              <thead><tr><th className={th}>Código</th><th className={th}>Serviço</th><th className={th}>Frente</th><th className={th}>Unidade</th><th className={th + " text-right"}>Preço ref.</th>{can(actor, "proposals.view_costs") && <th className={th + " text-right"}>Custo ref.</th>}<th className={th}></th></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className={s.isActive ? "" : "opacity-50"}>
                    <td className={td + " text-xs text-ink-3"}>{s.code}</td>
                    <td className={td}><span className="font-semibold">{s.name}</span>{s.description && <span className="block text-[13px] text-ink-2">{s.description}</span>}</td>
                    <td className={td}><Badge>{BUSINESS_LINES[s.businessLine]}</Badge></td>
                    <td className={td + " text-ink-2"}>{s.unit}</td>
                    <td className={td + " text-right tabular"}>{s.defaultPriceCents !== null ? formatBRL(s.defaultPriceCents) : <span className="text-ink-3">a definir</span>}</td>
                    {can(actor, "proposals.view_costs") && <td className={td + " text-right tabular text-ink-2"}>{s.defaultCostCents !== null ? formatBRL(s.defaultCostCents) : "—"}</td>}
                    <td className={td}>{manage && <Link href={`/propostas/servicos?editar=${s.id}`} className="text-sm font-semibold text-motion">Editar</Link>}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>
        {manage && (
          <Panel title={editing ? `Editar ${editing.name}` : "Novo serviço"} action={editing && <Link href="/propostas/servicos" className="text-sm text-ink-3">Cancelar</Link>}>
            <ServiceForm key={editing?.id ?? "novo"} canSeeCosts={can(actor, "proposals.view_costs")} initial={editing} />
          </Panel>
        )}
      </div>
    </>
  );
}
