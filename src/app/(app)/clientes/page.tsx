import Link from "next/link";
import { Star, Plus, Search } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listCompanies } from "@/server/modules/companies";
import { can } from "@/server/auth/rbac";
import { Badge, ButtonLink, EmptyState, Input, PageHeader, Select, Table, td, th, Button } from "@/components/ui";
import { COMPANY_STATUS, formatDate } from "@/lib/format";

export const metadata = { title: "Clientes" };
const tone = { lead: "motion", client: "done", inactive: "neutral", lost: "rec" } as const;

export default async function Clients({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; pagina?: string; estrategicos?: string }> }) {
  const actor = await requirePage("clients.view");
  const sp = await searchParams;
  const r = await listCompanies(getDb(), actor, { q: sp.q, status: sp.status || undefined, strategic: sp.estrategicos === "1", page: Number(sp.pagina ?? 1) });
  const qs = (p: number) => `?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.status ? { status: sp.status } : {}), pagina: String(p) })}`;
  return (
    <>
      <PageHeader title="Clientes" subtitle={`${r.total} cadastro(s) entre leads, clientes e inativos`}
        actions={can(actor, "clients.create") && <ButtonLink href="/clientes/novo"><Plus size={16} />Novo cliente</ButtonLink>} />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <div className="relative min-w-60 flex-1"><Search size={16} className="absolute left-3 top-3 text-ink-3" /><Input name="q" defaultValue={sp.q} placeholder="Buscar por nome, segmento, cidade ou CNPJ" className="pl-9" /></div>
        <Select name="status" defaultValue={sp.status ?? ""} className="w-40"><option value="">Todas as situações</option>{Object.entries(COMPANY_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <label className="flex items-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-panel px-3 text-sm"><input type="checkbox" name="estrategicos" value="1" defaultChecked={sp.estrategicos === "1"} /> Estratégicos</label>
        <Button variant="secondary" type="submit">Filtrar</Button>
      </form>
      {r.rows.length === 0 ? (
        <EmptyState title={sp.q || sp.status ? "Nenhum cadastro encontrado com esses filtros" : "Nenhum cliente cadastrado ainda"}
          description={sp.q || sp.status ? "Tente outro termo ou limpe os filtros." : "Cadastre o primeiro lead ou cliente para começar a acompanhar oportunidades, propostas e projetos."}
          action={can(actor, "clients.create") && <ButtonLink href="/clientes/novo">Cadastrar cliente</ButtonLink>} />
      ) : (
        <div className="rounded-[var(--radius-panel)] border border-line bg-panel">
          <Table>
            <thead><tr><th className={th}>Empresa</th><th className={th}>Situação</th><th className={th}>Segmento</th><th className={th}>Cidade</th><th className={th}>Em aberto</th><th className={th}>Responsável</th><th className={th}>Atualizado</th></tr></thead>
            <tbody>
              {r.rows.map((c) => (
                <tr key={c.id} className="hover:bg-canvas/60">
                  <td className={td}><Link href={`/clientes/${c.id}`} className="font-semibold hover:text-motion">{c.name}</Link>{c.isStrategic && <Star size={13} className="ml-1.5 inline fill-pending text-pending" aria-label="Estratégico" />}</td>
                  <td className={td}><Badge tone={tone[c.status]}>{COMPANY_STATUS[c.status]}</Badge></td>
                  <td className={td + " text-ink-2"}>{c.segment ?? "—"}</td>
                  <td className={td + " text-ink-2"}>{[c.city, c.state].filter(Boolean).join(" / ") || "—"}</td>
                  <td className={td + " text-ink-2 tabular"}>{c.openOpps} oport. · {c.activeProjects} proj.</td>
                  <td className={td + " text-ink-2"}>{c.ownerName ?? "—"}</td>
                  <td className={td + " text-ink-3"}>{formatDate(c.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          {r.pages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-ink-3">Página {r.page} de {r.pages}</span>
              <span className="flex gap-2">
                {r.page > 1 && <ButtonLink variant="secondary" href={qs(r.page - 1)}>Anterior</ButtonLink>}
                {r.page < r.pages && <ButtonLink variant="secondary" href={qs(r.page + 1)}>Próxima</ButtonLink>}
              </span>
            </div>
          )}
        </div>
      )}
    </>
  );
}
