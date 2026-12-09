import { and, desc, eq, ilike, lt, type SQL } from "drizzle-orm";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { auditLog, users } from "@/server/db/schema";
import { Badge, Button, ButtonLink, Input, Panel, Select } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Auditoria" };
const ACTOR: Record<string, { l: string; t: "neutral" | "motion" | "pending" | "studio" }> = { user: { l: "Pessoa", t: "neutral" }, jarvis: { l: "Jarvis", t: "motion" }, automation: { l: "Automação", t: "pending" }, system: { l: "Sistema", t: "studio" } };

export default async function Audit({ searchParams }: { searchParams: Promise<{ acao?: string; tipo?: string; antes?: string }> }) {
  await requirePage("audit.view");
  const sp = await searchParams;
  const conds: SQL[] = [];
  if (sp.acao) conds.push(ilike(auditLog.action, `%${sp.acao}%`));
  if (sp.tipo) conds.push(eq(auditLog.actorType, sp.tipo as "user"));
  if (sp.antes && /^\d+$/.test(sp.antes)) conds.push(lt(auditLog.id, Number(sp.antes)));
  const rows = await getDb().select({ a: auditLog, who: users.name }).from(auditLog).leftJoin(users, eq(users.id, auditLog.actorUserId))
    .where(conds.length ? and(...conds) : undefined).orderBy(desc(auditLog.id)).limit(100);
  const next = rows.length === 100 ? rows[rows.length - 1].a.id : null;
  return (
    <>
      <form className="mb-4 flex flex-wrap gap-2">
        <Input name="acao" defaultValue={sp.acao} placeholder="Ação (ex.: proposal, user.update, jarvis)" className="min-w-56 flex-1" />
        <Select name="tipo" defaultValue={sp.tipo ?? ""} className="w-40"><option value="">Todos os autores</option>{Object.entries(ACTOR).map(([k, v]) => <option key={k} value={k}>{v.l}</option>)}</Select>
        <Button variant="secondary" type="submit">Filtrar</Button>
      </form>
      <Panel padded={false}>
        <ul>
          {rows.map(({ a, who }) => (
            <li key={a.id} className="border-b border-line px-5 py-2.5 text-sm last:border-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="w-28 text-[12.5px] text-ink-3 tabular">{formatDateTime(a.at)}</span>
                <Badge tone={ACTOR[a.actorType].t}>{ACTOR[a.actorType].l}{a.agentKey && a.actorType !== "user" ? ` · ${a.agentKey}` : ""}</Badge>
                <code className="text-[12.5px]">{a.action}</code>
                <span className="text-ink-2">{who ?? ""}</span>
                {a.entityType && <span className="text-[12px] text-ink-3">{a.entityType} {a.entityId?.slice(0, 8)}</span>}
                {a.ip && <span className="text-[12px] text-ink-3">IP {a.ip}</span>}
              </div>
              {(a.before || a.after || a.metadata) ? (
                <details className="mt-1"><summary className="cursor-pointer text-[12px] text-ink-3">detalhes</summary>
                  <pre className="mt-1 max-h-64 overflow-auto rounded bg-canvas p-2 text-[11.5px]">{JSON.stringify({ antes: a.before, depois: a.after, meta: a.metadata }, null, 2)}</pre>
                </details>
              ) : null}
            </li>
          ))}
          {rows.length === 0 && <li className="px-5 py-4 text-sm text-ink-2">Nenhum registro com esses filtros.</li>}
        </ul>
      </Panel>
      {next && <div className="mt-3"><ButtonLink variant="secondary" href={`/configuracoes/auditoria?${new URLSearchParams({ ...(sp.acao ? { acao: sp.acao } : {}), ...(sp.tipo ? { tipo: sp.tipo } : {}), antes: String(next) })}`}>Registros anteriores</ButtonLink></div>}
    </>
  );
}
