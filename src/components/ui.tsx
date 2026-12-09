import clsx from "clsx";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export const cx = clsx;

type Variant = "primary" | "secondary" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-motion text-white hover:bg-motion-dark disabled:bg-motion/50",
  secondary: "bg-panel text-ink border border-line-strong hover:border-ink-3 disabled:opacity-50",
  ghost: "text-ink-2 hover:bg-canvas hover:text-ink",
  danger: "bg-panel text-rec border border-rec/40 hover:bg-rec-soft",
};
const base = "inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] px-3.5 h-9 text-sm font-semibold transition-colors disabled:cursor-not-allowed whitespace-nowrap";

export function Button({ variant = "primary", className, ...p }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={cx(base, variants[variant], className)} {...p} />;
}
export function ButtonLink({ variant = "primary", className, ...p }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={cx(base, variants[variant], className)} {...p} />;
}

const control = "rounded-[var(--radius-control)] border border-line-strong bg-panel px-3 h-10 text-sm text-ink placeholder:text-ink-3 focus:border-motion focus:outline-none focus:ring-2 focus:ring-motion/20 disabled:bg-canvas aria-[invalid=true]:border-rec";
/** Ocupa a largura toda, a menos que a tela defina uma largura própria (w-40, w-60…). */
const width = (className?: string) => (/(^|\s)(\w+:)?w-/.test(className ?? "") ? "" : "w-full");
export function Input({ className, ...p }: ComponentProps<"input">) { return <input className={cx(control, width(className), className)} {...p} />; }
export function Select({ className, ...p }: ComponentProps<"select">) { return <select className={cx(control, width(className), "pr-8", className)} {...p} />; }
export function Textarea({ className, ...p }: ComponentProps<"textarea">) { return <textarea className={cx(control, width(className), "h-auto py-2 min-h-24", className)} {...p} />; }

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1.5 block text-[13px] font-semibold text-ink-2">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs font-medium text-rec">{error}</span> : hint ? <span className="mt-1 block text-xs text-ink-3">{hint}</span> : null}
    </label>
  );
}

export function Panel({ title, action, children, className, padded = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cx("rounded-[var(--radius-panel)] border border-line bg-panel", className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {action}
        </header>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-semibold leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

type Tone = "neutral" | "motion" | "rec" | "pending" | "done" | "studio";
const tones: Record<Tone, string> = {
  neutral: "bg-canvas text-ink-2 border-line",
  motion: "bg-motion-soft text-motion-dark border-motion/20",
  rec: "bg-rec-soft text-rec border-rec/20",
  pending: "bg-pending-soft text-pending border-pending/20",
  done: "bg-done-soft text-done border-done/20",
  studio: "bg-studio text-white border-studio",
};
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap", tones[tone], className)}>{children}</span>;
}

export function EmptyState({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-[var(--radius-panel)] border border-dashed border-line-strong bg-panel/60 px-6 py-8">
      <p className="font-display text-base font-semibold">{title}</p>
      {description && <p className="max-w-prose text-sm text-ink-2">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "motion", children }: { tone?: "motion" | "rec" | "pending" | "done"; children: ReactNode }) {
  const t = { motion: "border-motion/30 bg-motion-soft text-ink", rec: "border-rec/30 bg-rec-soft text-ink", pending: "border-pending/30 bg-pending-soft text-ink", done: "border-done/30 bg-done-soft text-ink" }[tone];
  return <div role="status" className={cx("rounded-[var(--radius-control)] border px-4 py-3 text-sm", t)}>{children}</div>;
}

export function FormMessage({ state }: { state: { ok: boolean; message?: string } | null }) {
  if (!state?.message) return null;
  return <p role={state.ok ? "status" : "alert"} className={cx("text-sm font-medium", state.ok ? "text-done" : "text-rec")}>{state.message}</p>;
}

/** Tabela responsiva: em telas pequenas vira rolagem horizontal, sem quebrar o layout. */
export function Table({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">{children}</table></div>;
}
export const th = "px-4 py-2.5 text-xs font-semibold text-ink-3 border-b border-line bg-canvas/60";
export const td = "px-4 py-3 border-b border-line align-middle";

export function Stat({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: "rec" | "pending" | "done" }) {
  return (
    <div className="min-w-0">
      <p className="text-[13px] text-ink-2">{label}</p>
      <p className={cx("mt-0.5 font-display text-[22px] font-semibold tabular leading-tight", tone === "rec" && "text-rec", tone === "pending" && "text-pending", tone === "done" && "text-done")}>{value}</p>
      {note && <p className="mt-0.5 text-xs text-ink-3">{note}</p>}
    </div>
  );
}

/** Abas por link (estado na URL — compartilhável e funciona sem JavaScript). */
export function Tabs({ items, current }: { items: { key: string; label: ReactNode; href: string; count?: number }[]; current: string }) {
  return (
    <nav aria-label="Seções" className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
      {items.map((t) => (
        <Link key={t.key} href={t.href} aria-current={t.key === current ? "page" : undefined}
          className={cx("-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold",
            t.key === current ? "border-motion text-ink" : "border-transparent text-ink-3 hover:text-ink")}>
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className="rounded-full bg-canvas px-1.5 text-[11px] text-ink-2 tabular">{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Lista de pares rótulo/valor para fichas e detalhes. */
export function KeyValues({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-xs font-semibold text-ink-3">{i.label}</dt>
          <dd className="mt-0.5 break-words text-sm">{i.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
