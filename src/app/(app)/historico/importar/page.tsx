import Link from "next/link";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/auth/rbac";
import { listHistoryImports, listHistoryReference } from "@/server/modules/history";
import { ActionButton } from "@/components/forms";
import { Badge, EmptyState, Notice, PageHeader, Panel, Table, td, th } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { DATASETS, type DatasetKey } from "@/lib/history/datasets";
import { HistoryTabs } from "../shared";
import { UploadHistory } from "./UploadHistory";
import { undoHistoryImportAction } from "../actions";

export const metadata = { title: "Histórico — arquivos e importação" };

/** Arquivos auxiliares preservados linha a linha (consulta). */
const REFERENCE: DatasetKey[] = ["tabelas_custo", "resumo_mensal", "clientes", "conferencia_totais", "aba_teste", "folha", "equipamentos", "fluxo_caixa", "pautas"];

export default async function HistoryImport({ searchParams }: { searchParams: Promise<{ arquivo?: string }> }) {
  const actor = await requirePage("finance.view");
  const sp = await searchParams;
  const db = getDb();
  const imports = await listHistoryImports(db, actor);
  const canEdit = can(actor, "finance.edit") && can(actor, "projects.import") && can(actor, "projects.edit") && can(actor, "clients.create");
  const active = imports.filter((i) => i.status === "completed");
  const dataset = sp.arquivo && (REFERENCE as string[]).includes(sp.arquivo) ? (sp.arquivo as DatasetKey) : null;
  const ref = dataset ? await listHistoryReference(db, actor, dataset) : [];
  const cols = ref.length ? Object.keys(ref[0].data as Record<string, string>) : [];
  return (
    <>
      <PageHeader title="Histórico financeiro" subtitle="Carga dos CSVs gerados a partir da planilha de vendas e consulta dos arquivos auxiliares preservados." />
      <HistoryTabs actor={actor} current="importar" />
      <div className="space-y-6">
        {canEdit ? (
          <Panel title="Importar histórico">
            {active.length > 0 && <div className="mb-4"><Notice>Já existe um histórico carregado. Para substituir, desfaça a carga atual abaixo e envie os arquivos novos.</Notice></div>}
            <UploadHistory />
            <ul className="mt-4 space-y-1 text-[13px] text-ink-2">
              <li>• Tudo é conferido antes de gravar: se um arquivo tiver problema, nada é importado e a tela mostra o motivo.</li>
              <li>• Cada projeto vira um projeto do sistema (código BM-…), com o cliente reaproveitado quando já existir.</li>
              <li>• Os valores realizados ficam separados do valor contratado (previsto) e a carga inteira pode ser desfeita.</li>
            </ul>
          </Panel>
        ) : <Notice>Somente quem tem permissão financeira e de importação pode carregar o histórico.</Notice>}

        <Panel title="Cargas realizadas" padded={false}>
          {imports.length === 0 ? <EmptyState title="Nenhuma carga ainda" /> : (
            <Table>
              <thead><tr><th className={th}>Carga</th><th className={th}>Data e hora</th><th className={th}>Usuário</th><th className={th}>Conteúdo</th><th className={th}>Situação</th><th className={th}></th></tr></thead>
              <tbody>
                {imports.map((i) => {
                  const c = i.counts as Record<string, number>;
                  return (
                    <tr key={i.id}>
                      <td className={td + " font-semibold"}>{i.label}<span className="block text-xs font-normal text-ink-3">{(i.files as unknown[]).length} arquivos</span></td>
                      <td className={td + " whitespace-nowrap text-ink-2"}>{formatDateTime(i.createdAt)}</td>
                      <td className={td + " text-ink-2"}>{i.createdBy}</td>
                      <td className={td + " text-[13px] text-ink-2"}>{c.projects} projetos · {c.billings} lançamentos · {c.costItems} itens de custo · {c.issues} pontos de conferência</td>
                      <td className={td}>{i.status === "completed" ? <Badge tone="done">Ativa</Badge> : <Badge>Desfeita em {formatDateTime(i.undoneAt)}</Badge>}</td>
                      <td className={td}>{canEdit && i.status === "completed" && (
                        <ActionButton variant="danger" action={undoHistoryImportAction.bind(null, i.id)}
                          confirm="Desfazer esta carga? Os lançamentos, custos, registros de sócios e pontos de conferência serão apagados, e os projetos e clientes criados por ela serão retirados.">Desfazer</ActionButton>
                      )}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Panel>

        {active.length > 0 && (
          <Panel title="Arquivos auxiliares preservados" padded={false}>
            <div className="flex flex-wrap gap-2 px-5 py-4">
              {REFERENCE.map((k) => (
                <Link key={k} href={`/historico/importar?arquivo=${k}`} aria-current={dataset === k ? "true" : undefined}
                  className={dataset === k ? "rounded-full border border-motion bg-motion-soft px-3 py-1 text-[13px] font-semibold text-motion-dark" : "rounded-full border border-line-strong px-3 py-1 text-[13px] font-semibold text-ink-2 hover:text-ink"}>
                  {DATASETS[k].label}
                </Link>
              ))}
            </div>
            {dataset && (ref.length === 0 ? <p className="px-5 pb-5 text-sm text-ink-2">Este arquivo não veio na carga.</p> : (
              <Table>
                <thead><tr><th className={th}>Linha</th>{cols.map((c) => <th key={c} className={th}>{c}</th>)}</tr></thead>
                <tbody>
                  {ref.map((r) => (
                    <tr key={r.rowNumber}>
                      <td className={td + " text-ink-3 tabular"}>{r.rowNumber}</td>
                      {cols.map((c) => <td key={c} className={td + " max-w-xs break-words text-[13px]"}>{(r.data as Record<string, string>)[c]}</td>)}
                    </tr>
                  ))}
                </tbody>
              </Table>
            ))}
          </Panel>
        )}
      </div>
    </>
  );
}
