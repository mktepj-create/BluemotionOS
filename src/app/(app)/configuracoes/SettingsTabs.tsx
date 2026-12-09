"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

export function SettingsTabs({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Seções de configuração" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {items.map((t) => {
        const on = path === t.href || path.startsWith(t.href + "/");
        return (
          <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined}
            className={cx("-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold", on ? "border-motion text-ink" : "border-transparent text-ink-3 hover:text-ink")}>{t.label}</Link>
        );
      })}
    </nav>
  );
}
