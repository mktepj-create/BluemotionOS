import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { companies, activities, auditLog, tasks as tasksTable } from "@/server/db/schema";
import { createCompany, createContact, getCompanyProfile } from "@/server/modules/companies";
import { addActivity, createOpportunity, getOpportunity, moveOpportunity } from "@/server/modules/crm";
import { createProposal, getProposal, markProposalSent, registerClientDecision, submitProposalForApproval, updateProposal } from "@/server/modules/proposals";
import { decideApproval } from "@/server/modules/approvals-decide";
import { listApprovals } from "@/server/modules/approvals";
import { createProject, createTask, getProject, listTasks, updateTask } from "@/server/modules/projects";
import { getDashboard } from "@/server/modules/dashboard";
import { renderProposalPdf } from "@/server/modules/proposal-pdf";
import { makeUser, uid } from "../helpers";
import { writeFileSync, mkdirSync } from "node:fs";

/**
 * PROCESSO 1 — LEAD ATÉ PROJETO (teste ponta a ponta no nível de serviço, banco real).
 * Os nomes de empresa são gerados apenas para o teste e o banco de teste é recriado a cada execução.
 */
describe("Processo 1 — lead até projeto", () => {
  it("percorre todo o fluxo comercial e operacional com integridade e auditoria", async () => {
    const db = getDb();
    const vendedor = await makeUser("comercial", { name: "Vendedora Teste" });
    const diretor = await makeUser("direcao", { name: "Diretor Teste" });
    const editor = await makeUser("audiovisual", { name: "Editor Teste" });
    const nome = `Empresa Fluxo ${uid()}`;

    // 1. Cadastrar lead
    const lead = await createCompany(db, vendedor, { name: nome, segment: "Varejo", city: "Sumaré", state: "sp", source: "Indicação" });
    expect(lead.status).toBe("lead");
    await expect(createCompany(db, vendedor, { name: nome.toUpperCase() + " LTDA" })).rejects.toThrow(/cadastro equivalente/);
    const contato = await createContact(db, vendedor, { companyId: lead.id, name: "Contato Principal", email: "contato@exemplo.test", isPrimary: true });

    // 2-3. Registrar contato e criar oportunidade
    const opp = await createOpportunity(db, vendedor, { companyId: lead.id, contactId: contato.id, title: "Cobertura do evento de inauguração", estimatedValueCents: "R$ 30.000,00", businessLines: ["audiovisual", "eventos"] });
    expect(opp.estimatedValueCents).toBe(3_000_000);
    await addActivity(db, vendedor, { companyId: lead.id, opportunityId: opp.id, type: "call", subject: "Primeira ligação — interesse confirmado" });
    await moveOpportunity(db, vendedor, opp.id, "reuniao_agendada");
    await addActivity(db, vendedor, { companyId: lead.id, opportunityId: opp.id, type: "meeting", subject: "Reunião de briefing" });
    await moveOpportunity(db, vendedor, opp.id, "proposta_preparacao");
    await expect(moveOpportunity(db, vendedor, opp.id, "perdido")).rejects.toThrow(/motivo da perda/);

    // 4. Preparar proposta
    const prop = await createProposal(db, vendedor, {
      companyId: lead.id, opportunityId: opp.id, contactId: contato.id, title: "Cobertura audiovisual + painel de LED", validityDays: 10,
      paymentTerms: "50% na assinatura, 50% na entrega", deliveryTerms: "Material editado em até 7 dias úteis",
      items: [
        { description: "Captação audiovisual — 2 diárias", quantity: 2, unitPriceCents: "R$ 6.000,00", unitCostCents: "2.500,00" },
        { description: "Painel de LED 3x2 m com operação", quantity: 1, unitPriceCents: 1_200_000, unitCostCents: 700_000 },
      ],
    });
    // Ajuste antes da aprovação
    await updateProposal(db, vendedor, prop.id, {
      companyId: lead.id, opportunityId: opp.id, contactId: contato.id, title: "Cobertura audiovisual + painel de LED", paymentTerms: "50% / 50%",
      discountCents: 100_000,
      items: [
        { description: "Captação audiovisual — 2 diárias", quantity: 2, unitPriceCents: 600_000, unitCostCents: 250_000 },
        { description: "Painel de LED 3x2 m com operação", quantity: 1, unitPriceCents: 1_200_000, unitCostCents: 700_000 },
      ],
    });
    const full = await getProposal(db, vendedor, prop.id);
    expect(full.totals.totalCents).toBe(2_300_000);
    expect(full.totals.costCents).toBe(1_200_000);
    expect(full.totals.marginPct).toBeCloseTo(47.83, 1);

    // 5. Aprovar proposta (central de aprovações) — vendedor não pode aprovar
    const sub = await submitProposalForApproval(db, vendedor, prop.id);
    expect(sub.proposal.status).toBe("pending_approval");
    await expect(decideApproval(db, vendedor, sub.approval!.id, "approve")).rejects.toThrow(/proposals.approve/);
    await expect(markProposalSent(db, vendedor, prop.id)).rejects.toThrow(/aprovada internamente/);
    const pend = await listApprovals(db, diretor, { status: "pending" });
    expect(pend.some((a) => a.id === sub.approval!.id)).toBe(true);
    const decided = await decideApproval(db, diretor, sub.approval!.id, "approve", "Margem ok");
    expect(decided.status).toBe("executed");
    await expect(decideApproval(db, diretor, sub.approval!.id, "approve")).rejects.toThrow(/já foi decidida/);

    // PDF para o cliente (sem custos)
    const pdf = await renderProposalPdf(await getProposal(db, vendedor, prop.id));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    mkdirSync("evidence", { recursive: true });
    writeFileSync("evidence/proposta-teste-processo1.pdf", pdf);

    // 6-7. Enviar, registrar fechamento → oportunidade ganha e lead vira cliente
    await markProposalSent(db, vendedor, prop.id);
    const afterSend = await getOpportunity(db, vendedor, opp.id);
    expect(afterSend.stage.key).toBe("proposta_enviada");
    await expect(registerClientDecision(db, vendedor, prop.id, "rejected")).rejects.toThrow(/motivo/);
    await registerClientDecision(db, vendedor, prop.id, "accepted");
    const won = await getOpportunity(db, vendedor, opp.id);
    expect(won.stage.kind).toBe("won");
    const [cli] = await db.select().from(companies).where(eq(companies.id, lead.id));
    expect(cli.status).toBe("client");

    // 8. Criar projeto a partir da proposta aceita
    const projeto = await createProject(db, diretor, { companyId: lead.id, proposalId: prop.id, name: "Evento de inauguração", businessLine: "eventos", dueDate: "2027-02-10", memberIds: [editor.userId!] });
    expect(projeto.contractedValueCents).toBe(2_300_000);
    await expect(createProject(db, diretor, { companyId: lead.id, proposalId: prop.id, name: "Duplicado" })).rejects.toThrow(/Já existe um projeto/);

    // 9-10. Criar tarefas e organizar equipe
    const t1 = await createTask(db, diretor, { projectId: projeto.id, title: "Roteiro de captação", assigneeId: editor.userId, dueDate: "2027-01-20", priority: "high" });
    await createTask(db, diretor, { projectId: projeto.id, title: "Reservar painel de LED", dueDate: "2027-01-25" });
    const minhas = await listTasks(db, editor, { scope: "mine" });
    expect(minhas.map((t) => t.id)).toContain(t1.id);
    // O editor participa do projeto e vê as tarefas dele, mas não as de fora
    const doProjeto = await listTasks(db, editor, { projectId: projeto.id });
    expect(doProjeto.length).toBe(2);

    // 11. Acompanhar execução
    await updateTask(db, editor, t1.id, { status: "done" });
    const det = await getProject(db, diretor, projeto.id);
    expect(det.tasks.find((t) => t.id === t1.id)?.status).toBe("done");
    expect(det.members.map((m) => m.userId)).toContain(editor.userId);
    const [doneRow] = await db.select().from(tasksTable).where(eq(tasksTable.id, t1.id));
    expect(doneRow.completedAt).not.toBeNull();

    // Ficha do cliente consolida tudo
    const ficha = await getCompanyProfile(db, diretor, lead.id);
    expect(ficha.summary.totalContractedCents).toBe(2_300_000);
    expect(ficha.summary.lastMeeting?.subject).toBe("Reunião de briefing");
    expect(ficha.projects).toHaveLength(1);
    const acts = await db.select().from(activities).where(eq(activities.companyId, lead.id));
    expect(acts.length).toBeGreaterThanOrEqual(8);

    // Painel reflete os dados reais
    const dash = await getDashboard(db, diretor, "30d");
    expect(dash.financial!.contractedCents).toBeGreaterThanOrEqual(2_300_000);
    expect(dash.commercial!.wonCount).toBeGreaterThanOrEqual(1);

    // Auditoria registrou cada passo
    const trail = await db.select().from(auditLog).where(eq(auditLog.entityId, prop.id));
    expect(trail.map((t) => t.action)).toEqual(expect.arrayContaining(["proposal.create", "proposal.update", "proposal.submitted", "proposal.approved", "proposal.sent", "proposal.accepted"]));
  });
});
