import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listActiveUsersLite } from "@/server/modules/users";
import { PageHeader, Panel } from "@/components/ui";
import { ClientForm } from "../ClientForm";

export const metadata = { title: "Novo cliente" };
export default async function NewClient() {
  await requirePage("clients.create");
  const users = await listActiveUsersLite(getDb());
  return (<><PageHeader title="Novo cliente ou lead" subtitle="Se a empresa já existir (mesmo nome ou CNPJ), o sistema avisa e não duplica." /><Panel><ClientForm users={users} /></Panel></>);
}
