import Link from "next/link";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getOverrides, listDepartments, listRoles, listUsers } from "@/server/modules/users";
import { loadEffectivePermissions } from "@/server/auth/rbac";
import { PERMISSIONS, type Permission } from "@/server/auth/permissions";
import { Badge, Panel } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { NewUserForm, OverrideSelect, UserRowControls } from "./UserAdmin";

export const metadata = { title: "Usuários" };

export default async function Users({ searchParams }: { searchParams: Promise<{ usuario?: string }> }) {
  const actor = await requirePage("users.manage");
  const { usuario } = await searchParams;
  const db = getDb();
  const [users, roles, departments] = await Promise.all([listUsers(db), listRoles(db), listDepartments(db)]);
  const roleOpts = roles.map((r) => ({ key: r.key, name: r.name }));
  const deptOpts = departments.map((d) => ({ slug: d.slug, name: d.name }));
  const selected = users.find((u) => u.id === usuario);
  const [overrides, effective] = selected ? await Promise.all([getOverrides(db, selected.id), loadEffectivePermissions(db, selected.id)]) : [[], null];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        <Panel title={`Equipe (${users.length})`} padded={false}>
          <ul>
            {users.map((u) => (
              <li key={u.id} className="border-b border-line px-5 py-4 last:border-0">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm"><Link href={`/configuracoes/usuarios?usuario=${u.id}`} className="font-semibold hover:text-motion">{u.name}</Link>
                    <span className="ml-2 text-ink-3">{u.email}</span>
                    {u.status === "disabled" && <Badge tone="rec" className="ml-2">Desativado</Badge>}
                    {!u.hasPassword && <Badge tone="pending" className="ml-2">Senha não definida</Badge>}
                    {u.entraLinked && <Badge tone="motion" className="ml-2">Microsoft</Badge>}
                  </p>
                  <span className="text-xs text-ink-3">Último acesso: {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "nunca"}</span>
                </div>
                <UserRowControls id={u.id} roleKey={u.roleKey} departmentSlug={u.departmentSlug} status={u.status} roles={roleOpts} departments={deptOpts} isSelf={u.id === actor.userId} />
              </li>
            ))}
          </ul>
        </Panel>
        {selected && effective && (
          <Panel title={`Exceções individuais — ${selected.name}`} action={<Link href="/configuracoes/usuarios" className="text-sm text-ink-3">Fechar</Link>} padded={false}>
            <p className="px-5 pt-4 text-sm text-ink-2">Precedência: negação individual &gt; concessão individual &gt; departamento &gt; perfil. Alterar uma exceção encerra as sessões da pessoa.</p>
            <ul className="mt-2">
              {(Object.keys(PERMISSIONS) as Permission[]).map((p) => {
                const o = overrides.find((x) => x.permission === p);
                return (
                  <li key={p} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-2 text-sm last:border-0">
                    <span className="min-w-0"><span className={effective.permissions.has(p) ? "font-medium" : "text-ink-3"}>{PERMISSIONS[p]}</span> <code className="text-[11px] text-ink-3">{p}</code></span>
                    <span className="flex items-center gap-2">{effective.permissions.has(p) ? <Badge tone="done">tem</Badge> : <Badge>não tem</Badge>}<OverrideSelect userId={selected.id} permission={p} value={(o?.effect as "grant" | "deny") ?? "inherit"} /></span>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
      </div>
      <Panel title="Novo usuário"><NewUserForm roles={roleOpts} departments={deptOpts} /></Panel>
    </div>
  );
}
