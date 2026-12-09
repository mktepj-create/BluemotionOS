import Link from "next/link";
import { Plus, Search, Settings2 } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getPipelineBoard, staleOpportunities } from "@/server/modules/crm";
import { listActiveUsersLite } from "@/server/modules/users";
import { can } from "@/server/auth/rbac";
import { Button, ButtonLink, EmptyState, Input, PageHeader, Select, Notice } from "@/components/ui";
import { formatBRL, todayISO } from "@/lib/format";
import { Board } from "./Board";

export const metadata = { title: "Comercial" };

export default async function Pipeline({ searchParams }: { searchParams: Promise<{ q?: string; responsavel?: string }> }) {
  const actor = await requirePage("crm.view");
  const sp = await searchParams;
  const db = getDb();
  const all = can(actor, "crm.view_all");
  const [board, users, stale] = await Promise.all([
    getPipelineBoard(db, actor, { q: sp.q, ownerId: all ? sp.responsavel || undefined : undefined }),
    all ? listActiveUsersLite(db) : Promise.resolve([]),
    staleOpportunities(db, actor, 14),
  ]);
  const open = board.filter((c) => c.stage.kind === "open");
  const openCount = open.reduce((a, c) => a + c.items.length, 0);
  const openValue = open.reduce((a, c) => a + c.totalCents, 0);
  const total = board.reduce((a, c) => a + c.items.length, 0);

  return (
    <>
      <PageHeader title="Comercial" subtitle={`${openCount} oportunidade(s) em aberto · ${formatBRL(openValue)} em negociação${all ? "" : " · mostrando as suas"}`}
        actions={<>
          {can(actor, "crm.configure") && <ButtonLink variant="ghost" href="/comercial/etapas"><Settings2 size={15} />Etapas</ButtonLink>}
          {can(actor, "crm.edit") && <ButtonLink href="/comercial/nova"><Plus size={16} />Nova oportunidade</ButtonLink>}
        </>} />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <div className="relative min-w-60 flex-1 sm:max-w-sm"><Search size={16} className="absolute left-3 top-3 text-ink-3" /><Input name="q" defaultValue={sp.q} placeholder="Buscar oportunidade ou cliente" className="pl-9" /></div>
        {all && <Select name="responsavel" defaultValue={sp.responsavel ?? ""} className="w-48"><option value="">Todos os responsáveis</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>}
        <Button variant="secondary" type="submit">Filtrar</Button>
      </form>
      {stale.length > 0 && (
        <div className="mb-4"><Notice tone="pending"><b>{stale.length} oportunidade(s) parada(s) há mais de 14 dias</b> sem mudança de etapa nem atividade registrada: {stale.slice(0, 4).map((s, i) => <span key={s.id}>{i > 0 && ", "}<Link className="font-semibold underline" href={`/comercial/${s.id}`}>{s.companyName}</Link></span>)}{stale.length > 4 && "…"}</Notice></div>
      )}
      {total === 0 && !sp.q ? (
        <EmptyState title="O funil está vazio" description="Cadastre o cliente (ou lead) e abra a primeira oportunidade. A partir daí, propostas, fechamento e projeto ficam conectados."
          action={can(actor, "crm.edit") && <ButtonLink href="/comercial/nova">Abrir oportunidade</ButtonLink>} />
      ) : (
        <Board today={todayISO()} canEdit={can(actor, "crm.edit")} columns={board.map((c) => ({ stage: { id: c.stage.id, key: c.stage.key, name: c.stage.name, kind: c.stage.kind }, totalCents: c.totalCents, items: c.items.map((i) => ({ ...i, businessLines: i.businessLines ?? [] })) }))} />
      )}
    </>
  );
}
