import Link from "next/link";
import { Plus } from "lucide-react";
import { requirePage } from "@/server/web/session";
import { getDb } from "@/server/db/client";
import { getConversationTranscript, listConversations } from "@/server/ai/jarvis";
import { aiStatus } from "@/server/ai/router";
import { isAiPaused } from "@/server/modules/settings";
import { cx } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { JarvisChat } from "./JarvisChat";

export const metadata = { title: "Jarvis" };

export default async function JarvisPage({ searchParams }: { searchParams: Promise<{ c?: string; q?: string }> }) {
  const actor = await requirePage("jarvis.use");
  const sp = await searchParams;
  const [conversations, paused] = await Promise.all([listConversations(actor.userId!), isAiPaused(getDb())]);
  const current = sp.c ? await getConversationTranscript(actor.userId!, sp.c).catch(() => null) : null;
  const status = aiStatus();
  const available = status.available && !paused;
  const reason = paused ? "pausado pelo administrador em Configurações › Sistema" : status.reason;

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <Link href="/jarvis" className="mb-3 flex items-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-panel px-3 py-2 text-sm font-semibold hover:border-motion"><Plus size={15} />Nova conversa</Link>
        <p className="mb-1.5 px-1 text-xs font-semibold text-ink-3">Conversas recentes</p>
        <ul className="space-y-0.5">
          {conversations.length === 0 && <li className="px-1 text-sm text-ink-3">Nenhuma ainda.</li>}
          {conversations.map((c) => (
            <li key={c.id}>
              <Link href={`/jarvis?c=${c.id}`} className={cx("block rounded-[var(--radius-control)] px-2.5 py-2 text-sm hover:bg-panel", c.id === current?.conversation.id && "bg-panel font-semibold")}>
                <span className="line-clamp-2">{c.title ?? "Conversa"}</span>
                <span className="text-[11.5px] text-ink-3">{formatDateTime(c.updatedAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>
      <JarvisChat key={current?.conversation.id ?? "nova"} conversationId={current?.conversation.id ?? null} available={available} unavailableReason={reason}
        initial={(current?.messages ?? []).map((m) => ({ role: m.role, text: m.text, tools: m.tools }))} initialQuery={sp.q} userFirstName={actor.name.split(" ")[0]} />
    </div>
  );
}
