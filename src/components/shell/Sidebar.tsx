"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Gauge, Sparkles, KanbanSquare, Building2, FileText, FolderKanban, CheckSquare, ShieldCheck, Zap, Settings, Menu, X, FileUp, History } from "lucide-react";
import { cx } from "@/components/ui";
import type { NavItem } from "./nav";

const ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  gauge: Gauge, sparkles: Sparkles, kanban: KanbanSquare, building: Building2, file: FileText, folder: FolderKanban, check: CheckSquare, shield: ShieldCheck, zap: Zap, settings: Settings, upload: FileUp, history: History,
};

export function Sidebar({ items, upcoming, pendingApprovals }: { items: NavItem[]; upcoming: string[]; pendingApprovals: number }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const matches = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  // Só o item mais específico fica ativo (ex.: em /projetos/importar, "Importar projetos" e não "Projetos").
  const activeHref = items.filter((i) => matches(i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const active = (href: string) => href === activeHref;

  const nav = (
    <nav aria-label="Navegação principal" className="flex h-full flex-col">
      <Link href="/" className="flex items-baseline gap-1.5 px-5 pt-6 pb-7 text-white">
        <span className="font-display text-[19px] font-semibold tracking-[-0.02em]">bluemotion</span>
        <span className="rounded bg-motion px-1.5 py-px font-display text-[11px] font-semibold">OS</span>
      </Link>
      <ul className="flex-1 space-y-0.5 px-3">
        {items.map((i) => {
          const Icon = ICONS[i.icon];
          const on = active(i.href);
          return (
            <li key={i.href}>
              <Link href={i.href} aria-current={on ? "page" : undefined}
                className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors",
                  on ? "bg-studio-3 text-white" : "text-studio-ink hover:bg-studio-2 hover:text-white")}>
                <Icon size={17} className={on ? "text-[#8FB0FF]" : ""} />
                <span className="flex-1">{i.label}</span>
                {i.href === "/aprovacoes" && pendingApprovals > 0 && <span className="rounded-full bg-rec px-1.5 text-[11px] font-bold text-white tabular">{pendingApprovals}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <details className="mx-3 mb-4 rounded-lg px-3 py-2 text-studio-ink">
        <summary className="cursor-pointer text-[13px] font-medium hover:text-white">Próximos módulos</summary>
        <ul className="mt-2 space-y-1 text-[12.5px] leading-snug opacity-80">
          {upcoming.map((u) => <li key={u}>{u}</li>)}
        </ul>
      </details>
    </nav>
  );

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="fixed left-3 top-3 z-40 rounded-lg bg-studio p-2 text-white lg:hidden" aria-label="Abrir menu">
        <Menu size={20} />
      </button>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 bg-studio lg:block">{nav}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-studio/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-studio">
            <button type="button" onClick={() => setOpen(false)} className="absolute right-3 top-5 text-studio-ink" aria-label="Fechar menu"><X size={20} /></button>
            {nav}
          </aside>
        </div>
      )}
    </>
  );
}
