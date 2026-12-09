/**
 * Cálculo único de totais de proposta — puro, usado no servidor (tela, PDF, Jarvis, relatórios)
 * e no navegador (pré-visualização ao editar). Valores em centavos.
 */
export type ItemLike = { quantity: string | number; unitPriceCents: number; unitCostCents: number | null; discountCents: number };

export function computeTotals(items: ItemLike[], globalDiscountCents: number) {
  let subtotal = 0, cost = 0, costComplete = items.length > 0;
  const lines = items.map((i) => {
    const q = Number(i.quantity);
    const gross = Math.round(q * i.unitPriceCents);
    const total = gross - (i.discountCents ?? 0);
    const lineCost = i.unitCostCents === null || i.unitCostCents === undefined ? null : Math.round(q * i.unitCostCents);
    if (lineCost === null) costComplete = false; else cost += lineCost;
    subtotal += total;
    return { gross, total, cost: lineCost };
  });
  const total = subtotal - (globalDiscountCents ?? 0);
  const margin = costComplete ? total - cost : null;
  return {
    lines, subtotalCents: subtotal, discountCents: globalDiscountCents ?? 0, totalCents: total,
    costCents: costComplete ? cost : null, costIsComplete: costComplete, marginCents: margin,
    marginPct: margin !== null && total > 0 ? (margin / total) * 100 : null,
  };
}

/**
 * Agrupa os itens por seção (na ordem em que as seções aparecem), com subtotal por seção.
 * Itens sem seção formam um grupo sem título. Usado na tela e no PDF.
 */
export function groupBySection<T extends { section?: string | null }>(items: T[], lineTotals: number[]) {
  const groups: { section: string | null; indices: number[]; subtotalCents: number }[] = [];
  items.forEach((it, i) => {
    const key = it.section?.trim() || null;
    let g = groups.find((x) => x.section === key);
    if (!g) { g = { section: key, indices: [], subtotalCents: 0 }; groups.push(g); }
    g.indices.push(i);
    g.subtotalCents += lineTotals[i] ?? 0;
  });
  return groups;
}
