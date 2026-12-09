import { describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { createCompany } from "@/server/modules/companies";
import { createProposal, duplicateProposal, getProposal } from "@/server/modules/proposals";
import { renderProposalPdf } from "@/server/modules/proposal-pdf";
import { groupBySection } from "@/lib/proposal-totals";
import { makeUser, uid } from "../helpers";

/** Formato real dos orçamentos da Bluemotion: itens agrupados por ambiente/categoria, com unidade e subtotal. */
describe("propostas com seções e unidade", () => {
  it("agrupa por seção na ordem de aparição e soma subtotais", () => {
    const items = [{ section: "Loja 01" }, { section: "Loja 02" }, { section: "Loja 01" }, { section: null }, { section: "  " }];
    const g = groupBySection(items, [100, 200, 300, 40, 60]);
    expect(g.map((x) => x.section)).toEqual(["Loja 01", "Loja 02", null]);
    expect(g.map((x) => x.subtotalCents)).toEqual([400, 200, 100]);
    expect(g[0].indices).toEqual([0, 2]);
  });

  it("grava seção e unidade, mantém na nova versão e gera o PDF agrupado", async () => {
    const actor = await makeUser("comercial");
    const db = getDb();
    const company = await db.transaction((tx) => createCompany(tx, actor, { name: `Cliente Seções ${uid()}` }));
    const p = await db.transaction((tx) => createProposal(tx, actor, {
      companyId: company.id, title: "Produção e estrutura do evento",
      items: [
        { section: "Loja 01 — Som e iluminação", description: "Caixas de som em torres", quantity: 2, unit: "un.", unitPriceCents: 80_000, unitCostCents: 50_000 },
        { section: "Loja 01 — Som e iluminação", description: "Técnico", quantity: 1, unit: "prof.", unitPriceCents: 100_000, unitCostCents: 70_000 },
        { section: "Logística", description: "Montagem e desmontagem", quantity: 1, unit: "serviço", unitPriceCents: 50_000, unitCostCents: 30_000 },
      ],
    }));
    const full = await getProposal(db, actor, p.id);
    expect(full.items.map((i) => [i.section, i.unit])).toEqual([["Loja 01 — Som e iluminação", "un."], ["Loja 01 — Som e iluminação", "prof."], ["Logística", "serviço"]]);
    expect(full.totals.totalCents).toBe(310_000);
    const groups = groupBySection(full.items, full.totals.lines.map((l) => l.total));
    expect(groups.map((g) => g.subtotalCents)).toEqual([260_000, 50_000]);

    const copy = await db.transaction((tx) => duplicateProposal(tx, actor, p.id));
    const copyFull = await getProposal(db, actor, copy.id);
    expect(copyFull.items.map((i) => i.section)).toEqual(full.items.map((i) => i.section));
    expect(copyFull.items.map((i) => i.unit)).toEqual(full.items.map((i) => i.unit));

    const pdf = await renderProposalPdf(full);
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(2000);
  });
});
