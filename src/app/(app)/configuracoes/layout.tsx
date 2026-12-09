import { requireActor } from "@/server/web/session";
import { can } from "@/server/auth/rbac";
import { PageHeader } from "@/components/ui";
import { SettingsTabs } from "./SettingsTabs";
import { SETTINGS_SECTIONS } from "./sections";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  const items = SETTINGS_SECTIONS.filter((s) => can(actor, s.perm)).map(({ href, label }) => ({ href, label }));
  return (
    <>
      <PageHeader title="Configurações" />
      <SettingsTabs items={items} />
      {children}
    </>
  );
}
