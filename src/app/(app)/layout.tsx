import Link from "next/link";
import { eq } from "drizzle-orm";
import { Bell, LogOut } from "lucide-react";
import { requireActor } from "@/server/web/session";
import { can } from "@/server/auth/rbac";
import { getDb } from "@/server/db/client";
import { approvals, roles } from "@/server/db/schema";
import { unreadCount } from "@/server/modules/notifications";
import { NAV, UPCOMING } from "@/components/shell/nav";
import { Sidebar } from "@/components/shell/Sidebar";
import { JarvisCommand } from "@/components/shell/JarvisCommand";
import { logoutAction } from "./actions";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  const db = getDb();
  const items = NAV.filter((i) => can(actor, i.perm));
  const [{ n: pending }] = can(actor, "approvals.decide") || can(actor, "proposals.approve") || can(actor, "jarvis.authorize_agents")
    ? await db.select({ n: sql<number>`count(*)::int` }).from(approvals).where(eq(approvals.status, "pending"))
    : [{ n: 0 }];
  const unread = await unreadCount(db, actor.userId!);
  const [role] = actor.roleKey ? await db.select({ name: roles.name }).from(roles).where(eq(roles.key, actor.roleKey)) : [];

  return (
    <div className="min-h-dvh">
      <Sidebar items={items} upcoming={UPCOMING} pendingApprovals={pending} />
      <div className="lg:pl-60">
        <header className="sticky top-0 z-20 border-b border-line bg-canvas/90 backdrop-blur">
          <div className="flex h-16 items-center gap-3 pl-16 pr-4 sm:pr-6 lg:px-8">
            <JarvisCommand enabled={can(actor, "jarvis.use")} />
            <Link href="/notificacoes" className="relative rounded-full p-2 text-ink-2 hover:bg-panel hover:text-ink" aria-label={`Notificações (${unread} não lidas)`}>
              <Bell size={19} />
              {unread > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rec" />}
            </Link>
            <div className="hidden text-right sm:block">
              <p className="text-[13px] font-semibold leading-tight">{actor.name}</p>
              <p className="text-[12px] text-ink-3 leading-tight">{role?.name}</p>
            </div>
            <form action={logoutAction}>
              <button className="rounded-full p-2 text-ink-2 hover:bg-panel hover:text-ink" aria-label="Sair"><LogOut size={18} /></button>
            </form>
          </div>
        </header>
        <main className="mx-auto max-w-[1320px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
