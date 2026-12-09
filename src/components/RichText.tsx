import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Renderização segura de texto com marcação mínima (negrito, listas, títulos, links internos).
 * Não usa HTML bruto: todo o conteúdo vira texto do React, então nada vindo do modelo ou de dados
 * externos pode injetar scripts. Links só são criados para caminhos internos (/clientes/…).
 */
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|(?<![\w/])\/(?:clientes|comercial|propostas|projetos|tarefas|aprovacoes|automacoes|configuracoes|jarvis|notificacoes)(?:\/[\w-]+)*(?:\?[\w=&%-]+)?)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${keyBase}-${i++}`;
    if (tok.startsWith("**")) out.push(<strong key={k} className="font-semibold">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`")) out.push(<code key={k} className="rounded bg-canvas px-1 text-[0.92em]">{tok.slice(1, -1)}</code>);
    else out.push(<Link key={k} href={tok} className="font-semibold text-motion underline-offset-2 hover:underline">{tok}</Link>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const L = list.ordered ? "ol" : "ul";
    blocks.push(<L key={`l${blocks.length}`} className={list.ordered ? "ml-5 list-decimal space-y-1" : "ml-5 list-disc space-y-1"}>{list.items.map((it, j) => <li key={j}>{inline(it, `li${blocks.length}-${j}`)}</li>)}</L>);
    list = null;
  };
  lines.forEach((raw, idx) => {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || num) {
      const ordered = !!num && !bullet;
      if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] }; }
      list.items.push((bullet ?? num)![1]);
      return;
    }
    flush();
    if (!line.trim()) return;
    const h = /^#{1,4}\s+(.*)$/.exec(line);
    if (h) { blocks.push(<p key={`h${idx}`} className="pt-1 font-display font-semibold">{inline(h[1], `h${idx}`)}</p>); return; }
    blocks.push(<p key={`p${idx}`}>{inline(line, `p${idx}`)}</p>);
  });
  flush();
  return <div className="space-y-2 text-[14.5px] leading-relaxed">{blocks}</div>;
}
