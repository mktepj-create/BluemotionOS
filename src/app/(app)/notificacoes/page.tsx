import Link from "next/link";
import { requireActor } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { listNotifications } from "@/server/modules/notifications";
import { EmptyState, PageHeader, Panel, cx } from "@/components/ui";
import { ActionButton } from "@/components/forms";
import { RichText } from "@/components/RichText";
import { formatDateTime } from "@/lib/format";
import { markNotificationsRead } from "../actions";

export const metadata = { title: "Notificações" };

export default async function Notifications() {
  const actor = await requireActor();
  const rows = await listNotifications(getDb(), actor, { limit: 100 });
  const unread = rows.filter((r) => !r.readAt).length;
  return (
    <>
      <PageHeader title="Notificações" subtitle="Avisos das automações, decisões de aprovação e resumos diários."
        actions={unread > 0 && <ActionButton action={markNotificationsRead.bind(null, undefined)}>Marcar todas como lidas</ActionButton>} />
      {rows.length === 0 ? <EmptyState title="Nenhuma notificação" description="Quando uma automação encontrar algo que precisa da sua atenção, o aviso aparece aqui." /> : (
        <Panel padded={false}>
          <ul>
            {rows.map((n) => (
              <li key={n.id} className={cx("border-b border-line px-5 py-4 last:border-0", !n.readAt && "bg-motion-soft/40")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{!n.readAt && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-motion align-middle" />}{n.link ? <Link href={n.link} className="hover:text-motion">{n.title}</Link> : n.title}</p>
                    {n.body && <div className="mt-1 text-ink-2"><RichText text={n.body} /></div>}
                    <p className="mt-1 text-xs text-ink-3">{formatDateTime(n.createdAt)}</p>
                  </div>
                  {!n.readAt && <ActionButton variant="ghost" action={markNotificationsRead.bind(null, n.id)}>Marcar como lida</ActionButton>}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
