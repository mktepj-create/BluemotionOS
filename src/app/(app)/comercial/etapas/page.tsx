import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listStages } from "@/server/modules/crm";
import { PageHeader, Panel } from "@/components/ui";
import { StagesEditor, NewStageForm } from "./StagesEditor";

export const metadata = { title: "Etapas do funil" };

export default async function Stages() {
  await requirePage("crm.configure");
  const stages = await listStages(getDb(), true);
  return (
    <>
      <PageHeader title="Etapas do funil" subtitle="Renomeie, reordene, desative ou crie etapas. Etapas com oportunidades nunca são apagadas — apenas desativadas." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel padded={false}><StagesEditor stages={stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind, position: s.position, isActive: s.isActive, defaultProbability: s.defaultProbability }))} /></Panel>
        <Panel title="Nova etapa"><NewStageForm /></Panel>
      </div>
    </>
  );
}
