import Link from "next/link";
import { Tabs, cx } from "@/components/ui";
import { can, type Actor } from "@/server/auth/rbac";
import { formatBRL } from "@/lib/format";

/** Abas do histórico financeiro, conforme as permissões de quem está vendo. */
export function HistoryTabs({ actor, current, counts }: { actor: Actor; current: string; counts?: { issues?: number } }) {
  const items = [
    { key: "panorama", label: "Panorama", href: "/historico" },
    { key: "projetos", label: "Projetos", href: "/historico/projetos" },
    ...(can(actor, "finance.view_partners") ? [{ key: "socios", label: "Sócios", href: "/historico/socios" }] : []),
    { key: "despesas", label: "Despesas e ajustes", href: "/historico/despesas" },
    { key: "conferencia", label: "Conferência", href: "/historico/conferencia", count: counts?.issues },
    { key: "importar", label: "Arquivos e importação", href: "/historico/importar" },
  ];
  return <Tabs current={current} items={items} />;
}

/** Valor em reais; negativos em vermelho. */
export function Money({ cents, strong, className }: { cents: number | null | undefined; strong?: boolean; className?: string }) {
  return <span className={cx("tabular whitespace-nowrap", strong && "font-semibold", (cents ?? 0) < 0 && "text-rec", className)}>{formatBRL(cents ?? null)}</span>;
}

export function pct(v: number | null | undefined) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`;
}

export const RECEIPT_TONE: Record<string, "done" | "pending" | "rec" | "neutral" | "motion"> = {
  recebido: "done", a_receber: "pending", nao_recebido: "rec", sem_informacao: "neutral", previsto: "motion", orcamento: "neutral", sem_valor: "neutral", sem_pagamento: "neutral",
};

export function YearFilter({ years, current, base }: { years: string[]; current: string; base: string }) {
  const opts = [...years, "todos"];
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Período">
      {opts.map((y) => (
        <Link key={y} href={y === "todos" ? `${base}?ano=todos` : `${base}?ano=${y}`} aria-current={current === y ? "true" : undefined}
          className={cx("rounded-full border px-3 py-1 text-[13px] font-semibold", current === y ? "border-motion bg-motion-soft text-motion-dark" : "border-line-strong bg-panel text-ink-2 hover:text-ink")}>
          {y === "todos" ? "Todo o período" : y}
        </Link>
      ))}
    </div>
  );
}

/** Tabela compacta para painéis estreitos (sem largura mínima). */
export function SmallTable({ children }: { children: React.ReactNode }) {
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm">{children}</table></div>;
}
