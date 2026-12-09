import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getProject } from "@/server/modules/projects";
import { listActiveUsersLite } from "@/server/modules/users";
import { PageHeader, Panel } from "@/components/ui";
import { ProjectForm } from "../../ProjectForm";

export const metadata = { title: "Editar projeto" };

export default async function EditProject({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("projects.edit");
  const { id } = await params;
  const db = getDb();
  const [d, users] = await Promise.all([getProject(db, actor, id), listActiveUsersLite(db)]);
  const p = d.project;
  return (
    <>
      <PageHeader title={`Editar projeto #${p.number}`} />
      <Panel>
        <ProjectForm companies={[]} proposals={[]} users={users} lockedCompanyName={d.company.name} initial={{
          id: p.id, name: p.name, companyId: p.companyId, businessLine: p.businessLine, status: p.status, description: p.description,
          startDate: p.startDate, dueDate: p.dueDate, ownerId: p.ownerId, memberIds: d.members.map((m) => m.userId),
        }} />
      </Panel>
    </>
  );
}
