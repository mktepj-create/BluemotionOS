import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listActiveUsersLite } from "@/server/modules/users";
import { getCompanyProfile } from "@/server/modules/companies";
import { PageHeader, Panel } from "@/components/ui";
import { ClientForm } from "../../ClientForm";

export const metadata = { title: "Editar cliente" };
export default async function EditClient({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("clients.edit");
  const { id } = await params;
  const db = getDb();
  const [p, users] = await Promise.all([getCompanyProfile(db, actor, id), listActiveUsersLite(db)]);
  return (<><PageHeader title={`Editar ${p.company.name}`} /><Panel><ClientForm users={users} initial={p.company} /></Panel></>);
}
