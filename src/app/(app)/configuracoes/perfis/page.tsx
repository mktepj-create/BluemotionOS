import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { departmentPermissions, departments } from "@/server/db/schema";
import { listRoles } from "@/server/modules/users";
import { PERMISSIONS } from "@/server/auth/permissions";
import { Panel, Tabs } from "@/components/ui";
import { PermissionChecklist } from "./RoleMatrix";
import { setDepartmentPermissionsAction, setRolePermissionsAction } from "../actions";

export const metadata = { title: "Perfis e permissões" };

const GROUP_NAMES: Record<string, string> = {
  dashboard: "Visão geral", clients: "Clientes", crm: "Comercial", proposals: "Propostas", services: "Propostas", projects: "Projetos", tasks: "Tarefas",
  approvals: "Aprovações", finance: "Financeiro", jarvis: "Jarvis e IA", memory: "Jarvis e IA", automations: "Automações", integrations: "Integrações",
  email: "Integrações", audit: "Administração", users: "Administração", settings: "Administração",
};
function groups() {
  const map = new Map<string, { key: string; label: string }[]>();
  for (const [key, label] of Object.entries(PERMISSIONS)) {
    const g = GROUP_NAMES[key.split(".")[0]] ?? "Outros";
    if (!map.has(g)) map.set(g, []);
    map.get(g)!.push({ key, label });
  }
  return [...map.entries()].map(([title, items]) => ({ title, items }));
}

export default async function Roles({ searchParams }: { searchParams: Promise<{ perfil?: string; depto?: string }> }) {
  await requirePage("users.manage");
  const sp = await searchParams;
  const db = getDb();
  const roles = await listRoles(db);
  const depts = await db.select().from(departments).orderBy(departments.name);
  const deptPerms = await db.select().from(departmentPermissions);
  const role = roles.find((r) => r.key === sp.perfil) ?? (sp.depto ? null : roles.find((r) => r.key === "comercial") ?? roles[0]);
  const dept = sp.depto ? depts.find((d) => d.slug === sp.depto) : null;
  const g = groups();
  return (
    <div className="space-y-4">
      <Tabs current={dept ? `d:${dept.slug}` : `r:${role?.key}`} items={[
        ...roles.map((r) => ({ key: `r:${r.key}`, label: r.name, href: `/configuracoes/perfis?perfil=${r.key}` })),
        ...depts.map((d) => ({ key: `d:${d.slug}`, label: `Depto. ${d.name}`, href: `/configuracoes/perfis?depto=${d.slug}` })),
      ]} />
      {role && !dept && (
        <Panel title={`Perfil: ${role.name}`}>
          <p className="mb-4 text-sm text-ink-2">{role.description}{role.key === "admin" && " O perfil Administrador tem sempre acesso total e não pode ser editado."}</p>
          <PermissionChecklist key={role.key} groups={g} initial={role.permissions} locked={role.key === "admin"} save={setRolePermissionsAction.bind(null, role.key)} />
        </Panel>
      )}
      {dept && (
        <Panel title={`Departamento: ${dept.name}`}>
          <p className="mb-4 text-sm text-ink-2">Permissões adicionais concedidas a todas as pessoas deste departamento, somadas às do perfil de cada uma.</p>
          <PermissionChecklist key={dept.slug} groups={g} initial={deptPerms.filter((p) => p.departmentId === dept.id).map((p) => p.permission)} save={setDepartmentPermissionsAction.bind(null, dept.slug)} />
        </Panel>
      )}
    </div>
  );
}
