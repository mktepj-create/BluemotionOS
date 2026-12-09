import PDFDocument from "pdfkit";
import type { getProposal } from "./proposals";
import { formatBRL, formatCNPJ, formatDate } from "@/lib/format";
import { groupBySection } from "@/lib/proposal-totals";

type Full = Awaited<ReturnType<typeof getProposal>>;

const NAVY = "#0B1530";
const BLUE = "#2F6BFF";
const INK = "#1B2233";
const MUTED = "#6B7385";
const LINE = "#DCE1EA";

/** Gera o PDF da proposta para o cliente. Custos e margens NUNCA aparecem no documento. */
export function renderProposalPdf(full: Full): Promise<Buffer> {
  const { proposal: p, company, contact, items, totals } = full;
  const doc = new PDFDocument({ size: "A4", margin: 50, bufferPages: true, info: { Title: `Proposta ${p.number} — ${company.name}`, Author: "Bluemotion", Creator: "BLUEMOTION OS" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(chunks))));

  const W = doc.page.width - 100;
  // Cabeçalho
  doc.rect(0, 0, doc.page.width, 110).fill(NAVY);
  doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(22).text("BLUEMOTION", 50, 38, { characterSpacing: 3 });
  doc.font("Helvetica").fontSize(9).fillColor("#A9B8E8").text("Marketing · Audiovisual · Eventos · Mídia · Tecnologia", 50, 66);
  doc.font("Helvetica-Bold").fontSize(10).fillColor("#FFFFFF").text(`PROPOSTA Nº ${p.number}`, 50, 40, { width: W, align: "right" });
  doc.font("Helvetica").fontSize(9).fillColor("#A9B8E8").text(`Emitida em ${formatDate(p.approvedAt ?? p.createdAt)}`, 50, 56, { width: W, align: "right" });
  if (p.validUntil) doc.text(`Válida até ${formatDate(p.validUntil)}`, 50, 69, { width: W, align: "right" });

  doc.y = 135;
  doc.fillColor(BLUE).font("Helvetica-Bold").fontSize(8).text("PARA", 50, doc.y, { characterSpacing: 1.5 });
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(13).text(company.legalName || company.name);
  doc.font("Helvetica").fontSize(9.5).fillColor(MUTED);
  const lines = [company.cnpj ? `CNPJ ${formatCNPJ(company.cnpj)}` : null, [company.city, company.state].filter(Boolean).join(" / ") || null,
    contact ? `A/C ${contact.name}${contact.roleTitle ? ` — ${contact.roleTitle}` : ""}` : null, contact?.email ?? null].filter(Boolean);
  lines.forEach((l) => doc.text(l!));

  doc.moveDown(1.2);
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(16).text(p.title, { width: W });
  if (p.introduction) { doc.moveDown(0.5); doc.font("Helvetica").fontSize(10).fillColor(INK).text(p.introduction, { width: W, lineGap: 2 }); }

  // Tabela de itens
  doc.moveDown(1.2);
  const cols = { desc: 50, qty: 330, unit: 385, total: 470 };
  const header = () => {
    const y = doc.y;
    doc.rect(50, y, W, 22).fill("#F2F5FB");
    doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(8);
    doc.text("ITEM", cols.desc + 8, y + 7); doc.text("QTD", cols.qty - 15, y + 7, { width: 60, align: "right" });
    doc.text("UNITÁRIO", cols.unit, y + 7, { width: 75, align: "right" }); doc.text("TOTAL", cols.total, y + 7, { width: W + 50 - cols.total - 8, align: "right" });
    doc.y = y + 28;
  };
  header();
  const groups = groupBySection(items, totals.lines.map((l) => l.total));
  const withTitles = groups.some((g) => g.section);
  groups.forEach((g) => {
  if (withTitles) {
    if (doc.y + 40 > doc.page.height - 120) { doc.addPage(); doc.y = 60; header(); }
    const y = doc.y + 2;
    doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9.5).text((g.section ?? "Outros itens").toUpperCase(), cols.desc + 8, y, { width: 300, characterSpacing: 0.5 });
    doc.fillColor(MUTED).font("Helvetica").fontSize(8.5).text(`subtotal ${formatBRL(g.subtotalCents)}`, cols.unit, y + 1, { width: W + 50 - cols.unit - 8, align: "right" });
    doc.y = y + 18;
  }
  g.indices.forEach((idx) => {
    const it = items[idx];
    const line = totals.lines[idx];
    const h = Math.max(doc.heightOfString(it.description, { width: 250 }), 12) + 12;
    if (doc.y + h > doc.page.height - 120) { doc.addPage(); doc.y = 60; header(); }
    const y = doc.y;
    doc.fillColor(INK).font("Helvetica").fontSize(9.5).text(it.description, cols.desc + 8, y, { width: 250 });
    doc.text(`${Number(it.quantity).toLocaleString("pt-BR")}${it.unit ? ` ${it.unit}` : ""}`, cols.qty - 15, y, { width: 60, align: "right" });
    doc.text(formatBRL(it.unitPriceCents), cols.unit, y, { width: 75, align: "right" });
    doc.font("Helvetica-Bold").text(formatBRL(line.total), cols.total, y, { width: W + 50 - cols.total - 8, align: "right" });
    if (it.discountCents) doc.font("Helvetica").fontSize(8).fillColor(MUTED).text(`desconto ${formatBRL(it.discountCents)}`, cols.total, y + 12, { width: W + 50 - cols.total - 8, align: "right" });
    doc.y = y + h;
    doc.moveTo(50, doc.y - 4).lineTo(50 + W, doc.y - 4).strokeColor(LINE).lineWidth(0.6).stroke();
  });
  });

  // Totais
  doc.moveDown(0.6);
  const tx = 330, tw = W + 50 - tx;
  const row = (label: string, value: string, bold = false) => {
    const y = doc.y;
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 12 : 9.5).fillColor(bold ? NAVY : MUTED).text(label, tx, y, { width: tw / 2 });
    doc.fillColor(bold ? NAVY : INK).text(value, tx + tw / 2, y, { width: tw / 2 - 8, align: "right" });
    doc.moveDown(0.35);
  };
  if (totals.discountCents) { row("Subtotal", formatBRL(totals.subtotalCents)); row("Desconto", `− ${formatBRL(totals.discountCents)}`); }
  row("Investimento total", formatBRL(totals.totalCents), true);

  const block = (title: string, text?: string | null) => {
    if (!text) return;
    if (doc.y > doc.page.height - 140) { doc.addPage(); doc.y = 60; }
    doc.moveDown(1);
    doc.fillColor(BLUE).font("Helvetica-Bold").fontSize(8).text(title.toUpperCase(), 50, doc.y, { characterSpacing: 1.5 });
    doc.moveDown(0.3);
    doc.fillColor(INK).font("Helvetica").fontSize(9.5).text(text, 50, doc.y, { width: W, lineGap: 2 });
  };
  block("Prazo de entrega", p.deliveryTerms);
  block("Condições de pagamento", p.paymentTerms);
  block("Observações", p.notes);
  block("Validade", p.validUntil ? `Esta proposta é válida até ${formatDate(p.validUntil)}.` : null);

  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.font("Helvetica").fontSize(7.5).fillColor(MUTED).text(`Bluemotion · Proposta nº ${p.number} · página ${i + 1} de ${range.count}`, 50, doc.page.height - 40, { width: W, align: "center", lineBreak: false });
  }
  doc.end();
  return done;
}
