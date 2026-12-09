import { redirect } from "next/navigation";
import { requireActor } from "@/server/web/session";
import { can } from "@/server/auth/rbac";
import { SETTINGS_SECTIONS } from "./sections";

export default async function SettingsIndex() {
  const actor = await requireActor();
  const first = SETTINGS_SECTIONS.find((s) => can(actor, s.perm));
  redirect(first?.href ?? "/sem-acesso");
}
