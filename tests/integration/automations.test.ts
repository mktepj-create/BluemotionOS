import { describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { automationRuns, automations, notifications } from "@/server/db/schema";
import { runAutomation, setAutomationEnabled } from "@/server/automations/runner";
import { createTask } from "@/server/modules/projects";
import { createCompany } from "@/server/modules/companies";
import { createOpportunity, moveOpportunity } from "@/server/modules/crm";
import { createProposal, submitProposalForApproval, markProposalSent } from "@/server/modules/proposals";
import { decideApproval } from "@/server/modules/approvals-decide";
import { setSetting } from "@/server/modules/settings";
import { proposals } from "@/server/db/schema";
import { makeUser, uid } from "../helpers";

describe("automações", () => {
  it("avisa sobre tarefas atrasadas uma vez por dia por pessoa e registra a execução", async () => {
    const db = getDb();
    const resp = await makeUser("operacoes");
    await createTask(db, resp, { title: `Atrasada ${uid()}`, assigneeId: resp.userId, dueDate: "2020-01-01" });
    await createTask(db, resp, { title: `Atrasada ${uid()}`, assigneeId: resp.userId, dueDate: "2020-01-02" });
    const r1 = await runAutomation("operacoes.tarefas_atrasadas", "test");
    expect(r1.status).toBe("success");
    const mine = await db.select().from(notifications).where(and(eq(notifications.userId, resp.userId!), eq(notifications.kind, "tasks_overdue")));
    expect(mine).toHaveLength(1);
    expect(mine[0].title).toMatch(/^2 tarefa/);
    await runAutomation("operacoes.tarefas_atrasadas", "test");
    expect(await db.select().from(notifications).where(and(eq(notifications.userId, resp.userId!), eq(notifications.kind, "tasks_overdue")))).toHaveLength(1);
    const [a] = await db.select().from(automations).where(eq(automations.key, "operacoes.tarefas_atrasadas"));
    const runs = await db.select().from(automationRuns).where(eq(automationRuns.automationId, a.id));
    expect(runs.length).toBeGreaterThanOrEqual(2);
    expect(a.lastStatus).toBe("success");
  });

  it("avisa sobre proposta enviada sem retorno", async () => {
    const db = getDb();
    const dir = await makeUser("direcao");
    const c = await createCompany(db, dir, { name: `Sem Retorno ${uid()}` });
    const o = await createOpportunity(db, dir, { companyId: c.id, title: "Mídia indoor" });
    const p = await createProposal(db, dir, { companyId: c.id, opportunityId: o.id, title: "Plano de mídia", items: [{ description: "Inserções", quantity: 1, unitPriceCents: 100000 }] });
    const s = await submitProposalForApproval(db, dir, p.id);
    await decideApproval(db, dir, s.approval!.id, "approve");
    await markProposalSent(db, dir, p.id);
    await db.update(proposals).set({ sentAt: new Date(Date.now() - 8 * 86400_000) }).where(eq(proposals.id, p.id));
    await runAutomation("comercial.proposta_sem_retorno", "test");
    const n = await db.select().from(notifications).where(and(eq(notifications.userId, dir.userId!), eq(notifications.entityId, p.id)));
    expect(n).toHaveLength(1);
    expect(n[0].title).toMatch(/sem retorno há 8 dias/);
  });

  it("resumo diário usa dados reais e vai para a direção", async () => {
    const db = getDb();
    const dir = await makeUser("direcao");
    const r = await runAutomation("direcao.resumo_diario", "test");
    expect(r.status).toBe("success");
    const [n] = await db.select().from(notifications).where(and(eq(notifications.userId, dir.userId!), eq(notifications.kind, "daily_summary")));
    expect(n.body).toMatch(/Fonte: dados do BLUEMOTION OS/);
  });

  it("respeita desativação individual e o interruptor geral", async () => {
    const db = getDb();
    const admin = await makeUser("admin");
    await setAutomationEnabled(db, admin, "comercial.proxima_acao", false);
    expect((await runAutomation("comercial.proxima_acao", "schedule")).status).toBe("skipped");
    await setAutomationEnabled(db, admin, "comercial.proxima_acao", true);
    await setSetting(db, admin, "automations.paused", true);
    expect((await runAutomation("comercial.proxima_acao", "schedule")).status).toBe("skipped");
    await setSetting(db, admin, "automations.paused", false);
    expect((await runAutomation("comercial.proxima_acao", "schedule")).status).toBe("success");
    const colab = await makeUser("colaborador");
    await expect(runAutomation("comercial.proxima_acao", "manual", colab)).rejects.toThrow(/Permissão/);
  });

  it("oportunidade parada gera sugestão de follow-up", async () => {
    const db = getDb();
    const com = await makeUser("comercial");
    const c = await createCompany(db, com, { name: `Parada ${uid()}` });
    const o = await createOpportunity(db, com, { companyId: c.id, title: "Ativação de marca" });
    await moveOpportunity(db, com, o.id, "primeiro_contato");
    const { opportunities, activities } = await import("@/server/db/schema");
    const old = new Date(Date.now() - 30 * 86400_000);
    await db.update(opportunities).set({ stageChangedAt: old }).where(eq(opportunities.id, o.id));
    await db.update(activities).set({ occurredAt: old }).where(eq(activities.opportunityId, o.id));
    await runAutomation("comercial.oportunidade_parada", "test");
    const n = await db.select().from(notifications).where(and(eq(notifications.entityId, o.id), like(notifications.title, "Oportunidade parada%")));
    expect(n).toHaveLength(1);
  });
});
