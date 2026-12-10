import Link from "next/link";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getImportResults, getImportReview } from "@/server/modules/project-import";
import { requireId } from "@/server/modules/companies";
import { Badge, ButtonLink, Notice, PageHeader, Panel, Stat, Table, td, th } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { IMPORT_STATUS } from "../shared";
import { ImportReview } from "./ImportReview";

export const metadata = { title: "Conferir importação" };

const RESULT: Record<string, { label: string; tone: "done" | "pending" | "rec" }> = {
  imported: { label: "Importado", tone: "done" },
  skipped: { label: "Pulado", tone: "pending" },
  failed: { label: "Com problema", tone: "rec" },
};

export default async function ImportPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("projects.import");
  const id = requireId((await params).id, "importação");
  const db = getDb();
  const res = await getImportResults(db, actor, id);

  if (res.status === "draft") {
    const review = await getImportReview(db, actor, id);
    return (
      <>
        <PageHeader title="Conferir importação"
          subtitle={<>{review.fileName} · enviado por {res.userName} em {formatDateTime(review.createdAt)}. Revise a correspondência das colunas e as linhas; nada é gravado até você confirmar.</>}
          actions={<ButtonLink variant="secondary" href="/projetos/importar">Voltar</ButtonLink>} />
        <ImportReview initial={review} />
      </>
    );
  }

  const st = IMPORT_STATUS[res.status];
  return (
    <>
      <PageHeader title={res.status === "discarded" ? "Importação descartada" : "Resultado da importação"}
        subtitle={<>{res.fileName} · enviado por {res.userName} em {formatDateTime(res.createdAt)}{res.completedAt && <> · concluído em {formatDateTime(res.completedAt)}</>}</>}
        actions={<>
          <ButtonLink variant="secondary" href="/projetos/importar">Nova importação</ButtonLink>
          {res.rowsImported > 0 && <ButtonLink href="/projetos">Ver projetos</ButtonLink>}
        </>} />
      {res.status === "discarded" ? <Notice tone="pending">Este rascunho foi descartado: nada foi importado e a planilha lida foi apagada.</Notice> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Projetos importados" value={res.rowsImported} tone="done" />
            <Stat label="Pulados" value={res.rowsSkipped} tone={res.rowsSkipped ? "pending" : undefined} />
            <Stat label="Com problemas" value={res.rowsFailed} tone={res.rowsFailed ? "rec" : undefined} />
            <Stat label="Clientes novos" value={res.clientsCreated} />
            <Stat label="Tarefas criadas" value={res.tasksCreated} />
          </div>
          <Panel className="mt-6" title={<span className="inline-flex items-center gap-2">Linha a linha <Badge tone={st.tone}>{st.label}</Badge></span>} padded={false}>
            <Table>
              <thead><tr><th className={th}>Linha</th><th className={th}>Projeto</th><th className={th}>Cliente</th><th className={th}>Resultado</th><th className={th}>Detalhe</th></tr></thead>
              <tbody>
                {res.rows.map((r) => {
                  const original = r.original as Record<string, string>;
                  return (
                    <tr key={r.rowNumber} data-linha={r.rowNumber}>
                      <td className={td + " tabular text-ink-2"}>{r.rowNumber}</td>
                      <td className={td}>
                        {r.projectId && r.projectName
                          ? <Link href={`/projetos/${r.projectId}`} className="font-semibold hover:text-motion">#{r.projectNumber} {r.projectName}</Link>
                          : <span className="text-ink-2">{Object.values(original)[0] ?? "—"}</span>}
                      </td>
                      <td className={td + " text-ink-2"}>{r.companyName ?? "—"}</td>
                      <td className={td}><Badge tone={RESULT[r.result].tone}>{RESULT[r.result].label}</Badge>{r.tasksCreated > 0 && <span className="ml-1.5 text-[12px] text-ink-3">{r.tasksCreated} tarefa(s)</span>}</td>
                      <td className={td + " max-w-[30rem] text-[13px] text-ink-2"}>{r.message ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </Panel>
          <p className="mt-3 text-xs text-ink-3">Os dados originais de cada linha ficam guardados e aparecem na ficha do projeto. A planilha inteira não é mantida no sistema.</p>
        </>
      )}
    </>
  );
}
