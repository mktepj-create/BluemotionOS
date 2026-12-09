"use server";
import { revalidatePath } from "next/cache";
import { getDb } from "@/server/db/client";
import { runAction, formToObject, type ActionState } from "@/server/web/action";
import { assertCan } from "@/server/auth/rbac";
import { requireId } from "@/server/modules/companies";
import { createUser, updateUser, setPermissionOverride, setRolePermissions, setDepartmentPermissions } from "@/server/modules/users";
import { createPasswordResetToken } from "@/server/auth/session";
import { setSetting, SETTING_KEYS } from "@/server/modules/settings";
import { addMemory } from "@/server/modules/memory";
import { disconnectMicrosoft } from "@/server/integrations/microsoft/oauth";
import { audit } from "@/server/audit";

const link = (token: string) => `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/redefinir-senha/${token}`;

export async function createUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async (actor) => {
    const { setupToken, user } = await getDb().transaction((tx) => createUser(tx, actor, formToObject(fd) as never));
    revalidatePath("/configuracoes/usuarios");
    return { ok: true, message: `Usuário ${user.name} criado.`, data: setupToken ? { link: link(setupToken) } : {} };
  });
}

export async function updateUserAction(id: string, patch: { roleKey?: string; departmentSlug?: string | null; status?: "active" | "disabled"; jobTitle?: string | null }): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => updateUser(tx, actor, requireId(id, "usuário"), patch));
    revalidatePath("/configuracoes/usuarios");
  });
}

/** Link de definição/redefinição de senha (uso único, 1 hora). O administrador envia à pessoa por um canal seguro. */
export async function resetLinkAction(id: string): Promise<ActionState> {
  return runAction(async (actor) => {
    assertCan(actor, "users.manage");
    const token = await getDb().transaction(async (tx) => {
      const t = await createPasswordResetToken(tx, requireId(id, "usuário"), actor.userId);
      await audit(tx, actor, "user.reset_link", { entityType: "user", entityId: id });
      return t;
    });
    return { ok: true, data: { link: link(token) } };
  });
}

export async function setOverrideAction(userId: string, permission: string, effect: string): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => setPermissionOverride(tx, actor, requireId(userId, "usuário"), permission, effect as "grant" | "deny" | "inherit"));
    revalidatePath("/configuracoes/usuarios");
  });
}

export async function setRolePermissionsAction(roleKey: string, permissions: string[]): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => setRolePermissions(tx, actor, roleKey, permissions));
    revalidatePath("/configuracoes/perfis");
    return { ok: true, message: "Permissões do perfil salvas. As sessões continuam válidas; as novas permissões valem na próxima página aberta." };
  });
}

export async function setDepartmentPermissionsAction(slug: string, permissions: string[]): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => setDepartmentPermissions(tx, actor, slug, permissions));
    revalidatePath("/configuracoes/perfis");
    return { ok: true, message: "Permissões do departamento salvas." };
  });
}

export async function setSwitchAction(key: "ai" | "automations", paused: boolean): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => setSetting(tx, actor, key === "ai" ? SETTING_KEYS.aiPaused : SETTING_KEYS.automationsPaused, paused));
    revalidatePath("/", "layout");
  });
}

export async function addMemoryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return runAction(async (actor) => {
    const d = formToObject(fd);
    await getDb().transaction((tx) => addMemory(tx, actor, { ...d, subjectType: d.subjectType || null, subjectId: d.subjectId || null, supersedesId: d.supersedesId || null } as never));
    revalidatePath("/configuracoes/memoria");
    return { ok: true, message: "Registrado na memória do Jarvis." };
  });
}

export async function disconnectMicrosoftAction(): Promise<ActionState> {
  return runAction(async (actor) => {
    await getDb().transaction((tx) => disconnectMicrosoft(tx, actor));
    revalidatePath("/configuracoes/integracoes");
  });
}
