import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { searchMemory } from "@/server/modules/memory";
import { can } from "@/server/auth/rbac";
import { Badge, Button, EmptyState, Input, Panel, Select } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { MemoryForm } from "./MemoryForm";

export const metadata = { title: "Memória do Jarvis" };
const SCOPES: Record<string, string> = { company: "Empresa", client: "Cliente", project: "Projeto", process: "Processo", user: "Pessoal", conversation: "Conversa", decision: "Decisão", operational: "Operacional" };
const CONF = { confirmed: { l: "Confirmada", t: "done" }, reported: { l: "Informada", t: "motion" }, inferred: { l: "Inferida", t: "pending" } } as const;
const CLASS: Record<string, string> = { public: "Pública", internal: "Interna", confidential: "Confidencial", strategic: "Estratégica", personal: "Dados pessoais" };

export default async function Memory({ searchParams }: { searchParams: Promise<{ q?: string; escopo?: string; antigas?: string }> }) {
  const actor = await requirePage("jarvis.use");
  const sp = await searchParams;
  const rows = await searchMemory(getDb(), actor, { q: sp.q, scope: sp.escopo || undefined, includeSuperseded: sp.antigas === "1", limit: 100 });
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div>
        <form className="mb-4 flex flex-wrap gap-2" role="search">
          <Input name="q" defaultValue={sp.q} placeholder="Buscar na memória" className="min-w-56 flex-1" />
          <Select name="escopo" defaultValue={sp.escopo ?? ""} className="w-40"><option value="">Todos os níveis</option>{Object.entries(SCOPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <label className="flex items-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-panel px-3 text-sm"><input type="checkbox" name="antigas" value="1" defaultChecked={sp.antigas === "1"} />Incluir substituídas</label>
          <Button variant="secondary" type="submit">Buscar</Button>
        </form>
        {rows.length === 0 ? <EmptyState title="Nada registrado" description="A memória guarda fatos com origem, data e grau de confiabilidade — por exemplo, decisões da direção ou preferências de um cliente. O Jarvis consulta antes de responder." /> : (
          <Panel padded={false}>
            <ul>
              {rows.map((m) => (
                <li key={m.id} className={"border-b border-line px-5 py-3 last:border-0" + (m.supersededAt ? " opacity-60" : "")}>
                  <p className="flex flex-wrap items-center gap-1.5 text-[12px]">
                    <Badge>{SCOPES[m.scope]}</Badge><Badge tone={CONF[m.confidence].t}>{CONF[m.confidence].l}</Badge><Badge>{CLASS[m.classification]}</Badge>
                    {m.supersededAt && <Badge tone="rec">Substituída em {formatDateTime(m.supersededAt)}</Badge>}
                  </p>
                  <p className="mt-1.5 whitespace-pre-line text-sm">{m.content}</p>
                  <p className="mt-1 text-[12px] text-ink-3">Origem: {m.source}{m.sourceRef && ` (${m.sourceRef})`} · válida desde {formatDateTime(m.validFrom)}{m.author && ` · ${m.author}`}</p>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
      <Panel title="Registrar na memória"><MemoryForm canManage={can(actor, "memory.manage")} /></Panel>
    </div>
  );
}
