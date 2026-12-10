import Link from "next/link";
import { Download } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listImports } from "@/server/modules/project-import";
import { Badge, ButtonLink, EmptyState, PageHeader, Panel, Table, td, th } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { UploadArea } from "./UploadArea";
import { IMPORT_STATUS } from "./shared";

export const metadata = { title: "Importar projetos" };

export default async function ImportProjects() {
  const actor = await requirePage("projects.import");
  const history = await listImports(getDb(), actor);
  return (
    <>
      <PageHeader title="Importar projetos"
        subtitle="Traga para o sistema os projetos e trabalhos em andamento que hoje estão em planilhas. Eles passam a aparecer em Projetos, no painel geral e para o Jarvis."
        actions={<ButtonLink variant="secondary" href="/projetos/importar/modelo" prefetch={false}><Download size={16} />Planilha-modelo (opcional)</ButtonLink>} />
      <UploadArea />
      <div className="mt-8">
        <Panel title="Histórico de importações" padded={false}>
          {history.length === 0 ? <EmptyState title="Nenhuma importação ainda" description="Cada planilha enviada aparece aqui com data, responsável e resultado." /> : (
            <Table>
              <thead><tr>
                <th className={th}>Arquivo</th><th className={th}>Data e hora</th><th className={th}>Usuário</th>
                <th className={th + " text-right"}>Projetos identificados</th><th className={th + " text-right"}>Importados</th>
                <th className={th + " text-right"}>Pulados</th><th className={th + " text-right"}>Com problemas</th><th className={th}>Situação</th>
              </tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-canvas/60">
                    <td className={td}><Link href={`/projetos/importar/${h.id}`} className="font-semibold hover:text-motion">{h.fileName}</Link><span className="block text-xs uppercase text-ink-3">{h.format}</span></td>
                    <td className={td + " whitespace-nowrap text-ink-2"}>{formatDateTime(h.createdAt)}</td>
                    <td className={td + " text-ink-2"}>{h.userName}</td>
                    <td className={td + " text-right tabular"}>{h.rowsFound}</td>
                    <td className={td + " text-right tabular font-semibold"}>{h.status === "draft" || h.status === "discarded" ? "—" : h.rowsImported}</td>
                    <td className={td + " text-right tabular"}>{h.status === "draft" || h.status === "discarded" ? "—" : h.rowsSkipped}</td>
                    <td className={td + " text-right tabular"}>{h.rowsFailed > 0 ? <b className="text-rec">{h.rowsFailed}</b> : h.status === "draft" || h.status === "discarded" ? "—" : 0}</td>
                    <td className={td}><Badge tone={IMPORT_STATUS[h.status].tone}>{IMPORT_STATUS[h.status].label}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>
      </div>
    </>
  );
}
