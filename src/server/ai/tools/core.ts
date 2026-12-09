import { z } from "zod";
import { and, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { defineTool } from "./registry";
import { companies, users } from "../../db/schema";
import { createCompany, createContact, getCompanyProfile } from "../../modules/companies";
import { addActivity, createOpportunity, getPipelineBoard, moveOpportunity, staleOpportunities, listStages } from "../../modules/crm";
import { createProposal, getProposal, listProposals, listServices, submitProposalForApproval, markProposalSent, registerClientDecision } from "../../modules/proposals";
import { createProject, createTask, getProject, listProjects, listTasks, updateTask, workloadByPerson } from "../../modules/projects";
import { getAttentionItems, getDashboard } from "../../modules/dashboard";
import { addMemory, searchMemory } from "../../modules/memory";
import { listApprovals } from "../../modules/approvals";
import { formatBRL, todayISO } from "@/lib/format";
import { NotFoundError, ValidationError } from "../../errors";
import type { Tx } from "../../db/client";

const brl = (c: number | null | undefined) => (c === null || c === undefined ? null : formatBRL(c));
const reais = z.number().nonnegative().describe("Valor em reais (ex.: 1500.50)");
const toCents = (v: number | null | undefined) => (v === null || v === undefined ? null : Math.round(v * 100));
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Data no formato AAAA-MM-DD");

/** Resolve usuário por id, e-mail ou nome (para "atribua ao João"). */
async function resolveUser(tx: Tx, ref?: string | null) {
  if (!ref) return null;
  const r = ref.trim();
  const rows = await tx.select({ id: users.id, name: users.name, email: users.email }).from(users)
    .where(and(eq(users.status, "active"), or(sql`${users.id}::text = ${r}`, ilike(users.email, r), ilike(users.name, `%${r}%`))));
  if (rows.length === 0) throw new NotFoundError(`Nenhum usuário ativo encontrado para "${ref}"`);
  if (rows.length > 1) throw new ValidationError(`Mais de um usuário corresponde a "${ref}": ${rows.map((u) => u.name).join(", ")}. Especifique melhor.`);
  return rows[0];
}

export const coreTools = [
  // ------------------------------------------------------------------ Visão geral
  defineTool({
    name: "resumo_operacao", version: "1.0", domain: "direcao", risk: "read", permissions: ["dashboard.view"],
    description: "Retorna os indicadores reais da operação (comercial, projetos, tarefas, clientes, aprovações) e a lista do que precisa de atenção agora. Use para 'como está a operação', 'o que está atrasado', resumos diários.",
    input: z.object({ periodo: z.enum(["7d", "30d", "90d", "month", "year"]).default("30d").describe("Janela de comparação") }),
    run: async ({ tx, actor }, i) => {
      const d = await getDashboard(tx, actor, i.periodo);
      const attention = await getAttentionItems(tx, actor);
      return { fonte: "Indicadores calculados do banco do BLUEMOTION OS", hoje: todayISO(), indicadores: d, atencao: attention };
    },
  }),

  // ------------------------------------------------------------------ Clientes
  defineTool({
    name: "buscar_cliente", version: "1.0", domain: "clientes", risk: "read", permissions: ["clients.view"],
    description: "Procura clientes, leads e empresas pelo nome, razão social, segmento, cidade ou CNPJ. Retorna id, nome e status.",
    input: z.object({ termo: z.string().min(2).describe("Nome, parte do nome, segmento, cidade ou CNPJ"), status: z.enum(["lead", "client", "inactive", "lost"]).optional() }),
    run: async ({ tx }, i) => {
      const q = `%${i.termo}%`;
      const rows = await tx.select({ id: companies.id, nome: companies.name, status: companies.status, segmento: companies.segment, cidade: companies.city, estrategico: companies.isStrategic })
        .from(companies).where(and(isNull(companies.deletedAt), or(ilike(companies.name, q), ilike(companies.legalName, q), ilike(companies.segment, q), ilike(companies.city, q), ilike(companies.cnpj, `%${i.termo.replace(/\D/g, "") || "x"}%`)), i.status ? eq(companies.status, i.status) : undefined))
        .limit(15);
      return { encontrados: rows.length, clientes: rows };
    },
  }),
  defineTool({
    name: "ficha_cliente", version: "1.0", domain: "clientes", risk: "read", permissions: ["clients.view"],
    description: "Ficha completa de um cliente: contatos, oportunidades, propostas, projetos, tarefas pendentes, últimas atividades, total contratado e última reunião. Use para 'quanto esse cliente já contratou', 'qual foi a última reunião', 'o que está pendente'.",
    input: z.object({ cliente_id: z.string().uuid() }),
    run: async ({ tx, actor }, i) => {
      const p = await getCompanyProfile(tx, actor, i.cliente_id);
      return {
        cliente: { id: p.company.id, nome: p.company.name, status: p.company.status, segmento: p.company.segment, cidade: p.company.city, estrategico: p.company.isStrategic, responsavel: p.company.ownerName, observacoes: p.company.notes },
        resumo: { ...p.summary, totalContratado: brl(p.summary.totalContractedCents) },
        contatos: p.contacts.map((c) => ({ nome: c.name, cargo: c.roleTitle, email: c.email, telefone: c.phone, principal: c.isPrimary })),
        oportunidades: p.opportunities.map((o) => ({ id: o.id, titulo: o.title, etapa: o.stage, valor: brl(o.estimatedValueCents), proximaAcao: o.nextAction, data: o.nextActionDate })),
        propostas: p.proposals.map((x) => ({ id: x.id, numero: x.number, titulo: x.title, status: x.status, total: brl(Number(x.totalCents)) })),
        projetos: p.projects.map((x) => ({ id: x.id, numero: x.number, nome: x.name, status: x.status, frente: x.businessLine, prazo: x.dueDate })),
        tarefasPendentes: p.pendingTasks,
        ultimasAtividades: p.activities.slice(0, 10).map((a) => ({ tipo: a.type, assunto: a.subject, quando: a.occurredAt, por: a.user })),
      };
    },
  }),
  defineTool({
    name: "criar_cliente", version: "1.0", domain: "clientes", risk: "write", permissions: ["clients.create"],
    description: "Cadastra uma nova empresa (lead ou cliente) e, opcionalmente, o contato principal. Antes, use buscar_cliente para evitar duplicidade — o sistema também bloqueia duplicados.",
    input: z.object({
      nome: z.string().min(2), status: z.enum(["lead", "client"]).default("lead"), segmento: z.string().optional(), cidade: z.string().optional(), estado: z.string().max(2).optional(),
      cnpj: z.string().optional(), origem: z.string().optional().describe("Como o lead chegou (indicação, Instagram, evento...)"), observacoes: z.string().optional(),
      contato: z.object({ nome: z.string().min(2), email: z.string().email().optional(), telefone: z.string().optional(), cargo: z.string().optional() }).optional(),
    }),
    run: async ({ tx, actor }, i) => {
      const c = await createCompany(tx, actor, { name: i.nome, status: i.status, segment: i.segmento, city: i.cidade, state: i.estado, cnpj: i.cnpj, source: i.origem, notes: i.observacoes }, "jarvis");
      const contact = i.contato ? await createContact(tx, actor, { companyId: c.id, name: i.contato.nome, email: i.contato.email, phone: i.contato.telefone, roleTitle: i.contato.cargo, isPrimary: true }) : null;
      return { criado: true, cliente_id: c.id, nome: c.name, contato_id: contact?.id ?? null, link: `/clientes/${c.id}` };
    },
  }),
  defineTool({
    name: "registrar_atividade", version: "1.0", domain: "comercial", risk: "write", permissions: ["crm.edit"],
    description: "Registra no histórico do cliente uma ligação, reunião, e-mail, WhatsApp, visita ou anotação.",
    input: z.object({ cliente_id: z.string().uuid(), oportunidade_id: z.string().uuid().optional(), tipo: z.enum(["note", "call", "meeting", "email", "whatsapp", "visit"]), assunto: z.string().min(2), detalhes: z.string().optional() }),
    run: async ({ tx, actor }, i) => {
      const a = await addActivity(tx, actor, { companyId: i.cliente_id, opportunityId: i.oportunidade_id, type: i.tipo, subject: i.assunto, body: i.detalhes }, "jarvis");
      return { registrado: true, atividade_id: a.id };
    },
  }),

  // ------------------------------------------------------------------ Comercial
  defineTool({
    name: "consultar_funil", version: "1.0", domain: "comercial", risk: "read", permissions: ["crm.view"],
    description: "Mostra o funil comercial por etapa com as oportunidades, valores e próximas ações. Também lista as etapas disponíveis (com suas chaves).",
    input: z.object({ termo: z.string().optional().describe("Filtra por título ou empresa") }),
    run: async ({ tx, actor }, i) => {
      const board = await getPipelineBoard(tx, actor, { q: i.termo });
      return board.map((col) => ({
        etapa: col.stage.name, chave: col.stage.key, tipo: col.stage.kind, quantidade: col.items.length, total: brl(col.totalCents),
        oportunidades: col.items.slice(0, 20).map((o) => ({ id: o.id, numero: o.number, titulo: o.title, empresa: o.companyName, valor: brl(o.estimatedValueCents), proximaAcao: o.nextAction, data: o.nextActionDate, responsavel: o.ownerName })),
      }));
    },
  }),
  defineTool({
    name: "oportunidades_paradas", version: "1.0", domain: "comercial", risk: "read", permissions: ["crm.view"],
    description: "Lista oportunidades abertas sem movimentação nem atividade há N dias — candidatas a follow-up.",
    input: z.object({ dias: z.number().int().min(1).max(365).default(14) }),
    run: async ({ tx, actor }, i) => (await staleOpportunities(tx, actor, i.dias)).map((o) => ({ ...o, valor: brl(o.estimatedValueCents) })),
  }),
  defineTool({
    name: "criar_oportunidade", version: "1.0", domain: "comercial", risk: "write", permissions: ["crm.edit"],
    description: "Cria uma oportunidade comercial para um cliente/lead existente.",
    input: z.object({
      cliente_id: z.string().uuid(), titulo: z.string().min(3), valor_estimado: reais.optional(), etapa: z.string().default("lead").describe("Chave da etapa (ver consultar_funil)"),
      frentes: z.array(z.enum(["marketing", "audiovisual", "eventos", "midia", "tecnologia", "outros"])).default([]), origem: z.string().optional(),
      proxima_acao: z.string().optional(), data_proxima_acao: isoDate.optional(), previsao_fechamento: isoDate.optional(),
    }),
    run: async ({ tx, actor }, i) => {
      const o = await createOpportunity(tx, actor, { companyId: i.cliente_id, title: i.titulo, estimatedValueCents: toCents(i.valor_estimado), stageKey: i.etapa, businessLines: i.frentes, source: i.origem, nextAction: i.proxima_acao, nextActionDate: i.data_proxima_acao, expectedCloseDate: i.previsao_fechamento }, "jarvis");
      return { criada: true, oportunidade_id: o.id, numero: o.number, link: `/comercial/${o.id}` };
    },
  }),
  defineTool({
    name: "mover_oportunidade", version: "1.0", domain: "comercial", risk: "write", permissions: ["crm.edit"],
    description: "Move uma oportunidade para outra etapa do funil. Para 'perdido' informe o motivo. Ao mover para 'fechado' o lead vira cliente.",
    input: z.object({ oportunidade_id: z.string().uuid(), etapa: z.string().describe("Chave da etapa de destino"), motivo_perda: z.string().optional() }),
    run: async ({ tx, actor }, i) => {
      const o = await moveOpportunity(tx, actor, i.oportunidade_id, i.etapa, { lostReason: i.motivo_perda, via: "jarvis" });
      const stages = await listStages(tx);
      return { movida: true, etapa_atual: stages.find((s) => s.id === o.stageId)?.name };
    },
  }),

  // ------------------------------------------------------------------ Propostas
  defineTool({
    name: "listar_servicos", version: "1.0", domain: "propostas", risk: "read", permissions: ["proposals.view"],
    description: "Lista o catálogo de serviços da Bluemotion com preços e custos de referência (quando cadastrados). Use antes de montar uma proposta.",
    input: z.object({ frente: z.enum(["marketing", "audiovisual", "eventos", "midia", "tecnologia", "outros"]).optional() }),
    run: async ({ tx, actor }, i) => (await listServices(tx, actor)).filter((s) => !i.frente || s.businessLine === i.frente)
      .map((s) => ({ id: s.id, codigo: s.code, nome: s.name, frente: s.businessLine, unidade: s.unit, descricao: s.description, preco_referencia: brl(s.defaultPriceCents), custo_referencia: brl(s.defaultCostCents) })),
  }),
  defineTool({
    name: "consultar_propostas", version: "1.0", domain: "propostas", risk: "read", permissions: ["proposals.view"],
    description: "Lista propostas com status e totais. Filtre por status (draft, pending_approval, approved, sent, accepted, rejected) ou cliente. Use para 'propostas não aprovadas', 'propostas sem retorno'.",
    input: z.object({ status: z.enum(["draft", "pending_approval", "approved", "sent", "accepted", "rejected", "expired", "cancelled"]).optional(), cliente_id: z.string().uuid().optional(), sem_retorno_ha_dias: z.number().int().optional() }),
    run: async ({ tx, actor }, i) => {
      let rows = await listProposals(tx, actor, { status: i.status, companyId: i.cliente_id, limit: 50 });
      if (i.sem_retorno_ha_dias) {
        const cutoff = Date.now() - i.sem_retorno_ha_dias * 86400_000;
        rows = rows.filter((r) => r.status === "sent" && r.sentAt && r.sentAt.getTime() <= cutoff);
      }
      return rows.map((r) => ({ id: r.id, numero: r.number, titulo: r.title, cliente: r.companyName, status: r.status, total: brl(Number(r.totalCents)), enviada_em: r.sentAt, validade: r.validUntil }));
    },
  }),
  defineTool({
    name: "detalhar_proposta", version: "1.0", domain: "propostas", risk: "read", permissions: ["proposals.view"],
    description: "Detalhes de uma proposta: itens, totais e — se o usuário puder ver — custos e margem.",
    input: z.object({ proposta_id: z.string().uuid() }),
    run: async ({ tx, actor }, i) => {
      const p = await getProposal(tx, actor, i.proposta_id);
      return {
        numero: p.proposal.number, titulo: p.proposal.title, cliente: p.company.name, status: p.proposal.status, validade: p.proposal.validUntil,
        itens: p.items.map((it) => ({ descricao: it.description, quantidade: Number(it.quantity), unitario: brl(it.unitPriceCents), custo_unitario: brl(it.unitCostCents) })),
        total: brl(p.totals.totalCents), custo: brl(p.totals.costCents), margem: brl(p.totals.marginCents), margem_pct: p.totals.marginPct, custos_completos: p.totals.costIsComplete,
        condicoes: { pagamento: p.proposal.paymentTerms, prazo: p.proposal.deliveryTerms }, link: `/propostas/${p.proposal.id}`,
      };
    },
  }),
  defineTool({
    name: "criar_proposta", version: "1.1", domain: "propostas", risk: "write", permissions: ["proposals.edit"],
    description: "Cria uma proposta em RASCUNHO com itens, valores e (opcional) custos estimados. Nunca invente preços: use os do catálogo, do histórico do cliente ou os informados pelo usuário; se faltar preço, pergunte. A proposta não é enviada ao cliente por esta ferramenta.",
    input: z.object({
      cliente_id: z.string().uuid(), oportunidade_id: z.string().uuid().optional(), titulo: z.string().min(3),
      introducao: z.string().optional(), validade_dias: z.number().int().min(1).max(365).default(15),
      condicoes_pagamento: z.string().optional(), prazo_entrega: z.string().optional(), observacoes: z.string().optional(),
      desconto_geral: reais.optional(),
      itens: z.array(z.object({ servico_id: z.string().uuid().optional(), secao: z.string().max(120).optional().describe("Agrupamento no orçamento, ex.: 'Loja 01 — Som e iluminação', 'Logística'"), unidade: z.string().max(30).optional().describe("un., kit, prof., diária…"), descricao: z.string().min(2), quantidade: z.number().positive().default(1), valor_unitario: reais, custo_unitario: reais.optional(), desconto: reais.optional() })).min(1),
    }),
    run: async ({ tx, actor }, i) => {
      const p = await createProposal(tx, actor, {
        companyId: i.cliente_id, opportunityId: i.oportunidade_id, title: i.titulo, introduction: i.introducao, validityDays: i.validade_dias,
        paymentTerms: i.condicoes_pagamento, deliveryTerms: i.prazo_entrega, notes: i.observacoes, discountCents: toCents(i.desconto_geral) ?? 0,
        items: i.itens.map((it) => ({ serviceId: it.servico_id, section: it.secao, unit: it.unidade, description: it.descricao, quantity: it.quantidade, unitPriceCents: toCents(it.valor_unitario), unitCostCents: toCents(it.custo_unitario), discountCents: toCents(it.desconto) ?? 0 })),
      }, "jarvis");
      return { criada: true, status: "rascunho", proposta_id: p.id, numero: p.number, link: `/propostas/${p.id}`, proximo_passo: "Revisar e enviar para aprovação interna" };
    },
  }),
  defineTool({
    name: "enviar_proposta_para_aprovacao", version: "1.0", domain: "propostas", risk: "write", permissions: ["proposals.edit"],
    description: "Envia um rascunho de proposta para a aprovação interna (central de aprovações). Não envia nada ao cliente.",
    input: z.object({ proposta_id: z.string().uuid() }),
    run: async ({ tx, actor }, i) => {
      const r = await submitProposalForApproval(tx, actor, i.proposta_id);
      return { status: r.proposal.status, aprovacao_id: r.approval?.id ?? null, mensagem: r.approval ? "Aguardando aprovação interna" : "Aprovada automaticamente pela política vigente" };
    },
  }),
  defineTool({
    name: "registrar_envio_proposta", version: "1.0", domain: "propostas", risk: "write", permissions: ["proposals.send"],
    description: "Registra que uma proposta já aprovada foi enviada ao cliente (por qualquer canal). Use só quando o usuário confirmar o envio.",
    input: z.object({ proposta_id: z.string().uuid() }),
    run: async ({ tx, actor }, i) => { const p = await markProposalSent(tx, actor, i.proposta_id); return { status: p.status, enviada_em: p.sentAt }; },
  }),
  defineTool({
    name: "registrar_decisao_cliente", version: "1.0", domain: "propostas", risk: "write", permissions: ["proposals.send"],
    description: "Registra se o cliente aceitou ou recusou uma proposta enviada. Aceite fecha a oportunidade e converte o lead em cliente.",
    input: z.object({ proposta_id: z.string().uuid(), decisao: z.enum(["accepted", "rejected"]), motivo: z.string().optional() }),
    run: async ({ tx, actor }, i) => { const p = await registerClientDecision(tx, actor, i.proposta_id, i.decisao, i.motivo); return { status: p.status }; },
  }),

  // ------------------------------------------------------------------ Projetos e tarefas
  defineTool({
    name: "consultar_projetos", version: "1.0", domain: "projetos", risk: "read", permissions: ["projects.view"],
    description: "Lista projetos com status, prazo, responsável, tarefas abertas/atrasadas e indicação de atraso. status 'open' = em aberto.",
    input: z.object({ status: z.enum(["open", "planning", "active", "on_hold", "done", "cancelled"]).optional(), cliente_id: z.string().uuid().optional(), termo: z.string().optional() }),
    run: async ({ tx, actor }, i) => (await listProjects(tx, actor, { status: i.status, companyId: i.cliente_id, q: i.termo })).map((p) => ({
      id: p.id, numero: p.number, nome: p.name, cliente: p.companyName, status: p.status, frente: p.businessLine, prazo: p.dueDate, atrasado: p.isLate,
      responsavel: p.ownerName, tarefas_abertas: p.openTasks, tarefas_atrasadas: p.overdueTasks, tarefas_concluidas: p.doneTasks, valor_contratado: brl(p.contractedValueCents),
    })),
  }),
  defineTool({
    name: "detalhar_projeto", version: "1.0", domain: "projetos", risk: "read", permissions: ["projects.view"],
    description: "Detalhes de um projeto: equipe, proposta de origem e todas as tarefas.",
    input: z.object({ projeto_id: z.string().uuid() }),
    run: async ({ tx, actor }, i) => {
      const p = await getProject(tx, actor, i.projeto_id);
      return { projeto: { ...p.project, valor_contratado: brl(p.project.contractedValueCents) }, cliente: p.company, equipe: p.members, proposta: p.proposal, tarefas: p.tasks };
    },
  }),
  defineTool({
    name: "criar_projeto", version: "1.0", domain: "projetos", risk: "write", permissions: ["projects.edit"],
    description: "Cria um projeto para um cliente. Se vier de uma proposta, ela precisa estar ACEITA pelo cliente; o valor contratado é copiado dela.",
    input: z.object({
      cliente_id: z.string().uuid(), nome: z.string().min(3), proposta_id: z.string().uuid().optional(),
      frente: z.enum(["marketing", "audiovisual", "eventos", "midia", "tecnologia", "outros"]).default("outros"),
      inicio: isoDate.optional(), entrega: isoDate.optional(), descricao: z.string().optional(),
      responsavel: z.string().optional().describe("Nome, e-mail ou id do responsável"), equipe: z.array(z.string()).default([]).describe("Nomes ou e-mails da equipe"),
    }),
    run: async ({ tx, actor }, i) => {
      const owner = await resolveUser(tx, i.responsavel);
      const members = await Promise.all(i.equipe.map((m) => resolveUser(tx, m)));
      const p = await createProject(tx, actor, { companyId: i.cliente_id, name: i.nome, proposalId: i.proposta_id, businessLine: i.frente, startDate: i.inicio, dueDate: i.entrega, description: i.descricao, ownerId: owner?.id, memberIds: members.filter(Boolean).map((m) => m!.id), status: "planning" }, "jarvis");
      return { criado: true, projeto_id: p.id, numero: p.number, link: `/projetos/${p.id}` };
    },
  }),
  defineTool({
    name: "listar_tarefas", version: "1.0", domain: "tarefas", risk: "read", permissions: ["tasks.view"],
    description: "Lista tarefas abertas. escopo: 'minhas', 'atrasadas', 'sem_responsavel' ou 'todas'. Pode filtrar por projeto ou responsável.",
    input: z.object({ escopo: z.enum(["minhas", "atrasadas", "sem_responsavel", "todas"]).default("todas"), projeto_id: z.string().uuid().optional(), responsavel: z.string().optional() }),
    run: async ({ tx, actor }, i) => {
      const who = await resolveUser(tx, i.responsavel);
      const scope = i.escopo === "minhas" ? "mine" : i.escopo === "atrasadas" ? "overdue" : i.escopo === "sem_responsavel" ? "unassigned" : "all";
      const rows = await listTasks(tx, actor, { scope, projectId: i.projeto_id, assigneeId: who?.id, limit: 60 });
      return rows.map((t) => ({ id: t.id, titulo: t.title, status: t.status, prioridade: t.priority, prazo: t.dueDate, atrasada: t.isOverdue, responsavel: t.assigneeName, projeto: t.projectName, cliente: t.companyName }));
    },
  }),
  defineTool({
    name: "criar_tarefa", version: "1.0", domain: "tarefas", risk: "write", permissions: ["tasks.edit"],
    description: "Cria uma tarefa (avulsa ou de um projeto), com responsável, prazo e prioridade.",
    input: z.object({
      titulo: z.string().min(2), descricao: z.string().optional(), projeto_id: z.string().uuid().optional(), cliente_id: z.string().uuid().optional(),
      responsavel: z.string().optional().describe("Nome, e-mail ou id"), prazo: isoDate.optional(), prioridade: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
    }),
    run: async ({ tx, actor }, i) => {
      const who = await resolveUser(tx, i.responsavel);
      const t = await createTask(tx, actor, { title: i.titulo, description: i.descricao, projectId: i.projeto_id, companyId: i.cliente_id, assigneeId: who?.id, dueDate: i.prazo, priority: i.prioridade }, "jarvis");
      return { criada: true, tarefa_id: t.id, responsavel: who?.name ?? "sem responsável", prazo: t.dueDate };
    },
  }),
  defineTool({
    name: "atualizar_tarefa", version: "1.0", domain: "tarefas", risk: "write", permissions: ["tasks.edit"],
    description: "Atualiza status, responsável, prazo ou prioridade de uma tarefa.",
    input: z.object({ tarefa_id: z.string().uuid(), status: z.enum(["todo", "doing", "review", "done", "cancelled"]).optional(), responsavel: z.string().optional(), prazo: isoDate.optional(), prioridade: z.enum(["low", "medium", "high", "urgent"]).optional() }),
    run: async ({ tx, actor }, i) => {
      const who = await resolveUser(tx, i.responsavel);
      const t = await updateTask(tx, actor, i.tarefa_id, { status: i.status, assigneeId: who?.id, dueDate: i.prazo, priority: i.prioridade });
      return { atualizada: true, status: t.status, prazo: t.dueDate };
    },
  }),
  defineTool({
    name: "carga_da_equipe", version: "1.0", domain: "operacoes", risk: "read", permissions: ["tasks.view_all"],
    description: "Mostra tarefas abertas, atrasadas e urgentes por pessoa, para identificar sobrecarga e distribuir demandas.",
    input: z.object({}),
    run: async ({ tx, actor }) => workloadByPerson(tx, actor),
  }),

  // ------------------------------------------------------------------ Aprovações e memória
  defineTool({
    name: "aprovacoes_pendentes", version: "1.0", domain: "aprovacoes", risk: "read", permissions: ["approvals.view"],
    description: "Lista as ações aguardando aprovação humana.",
    input: z.object({}),
    run: async ({ tx, actor }) => (await listApprovals(tx, actor, { status: "pending" })).map((a) => ({ id: a.id, titulo: a.title, tipo: a.actionType, resumo: a.summary, solicitante: a.requesterName, desde: a.createdAt })),
  }),
  defineTool({
    name: "buscar_memoria", version: "1.0", domain: "memoria", risk: "read", permissions: ["jarvis.use"],
    description: "Pesquisa a memória registrada (decisões, preferências de clientes, processos, fatos operacionais), com data, origem e confiabilidade. Fatos substituídos não aparecem.",
    input: z.object({ termo: z.string().optional(), escopo: z.enum(["company", "client", "project", "process", "user", "decision", "operational"]).optional(), cliente_id: z.string().uuid().optional() }),
    run: async ({ tx, actor }, i) => (await searchMemory(tx, actor, { q: i.termo, scope: i.escopo, subjectType: i.cliente_id ? "company" : undefined, subjectId: i.cliente_id, limit: 15 }))
      .map((m) => ({ id: m.id, escopo: m.scope, conteudo: m.content, origem: m.source, confiabilidade: m.confidence, registrado_em: m.validFrom, por: m.author })),
  }),
  defineTool({
    name: "registrar_memoria", version: "1.0", domain: "memoria", risk: "write", permissions: ["jarvis.use"],
    description: "Registra um fato, decisão ou preferência informada pelo usuário para uso futuro. Informe a origem. Para corrigir um fato antigo, passe substitui_id.",
    input: z.object({
      escopo: z.enum(["client", "project", "user", "decision", "operational", "company", "process"]), conteudo: z.string().min(5), origem: z.string().min(2).describe("Ex.: 'informado por Nattan no Jarvis'"),
      confiabilidade: z.enum(["confirmed", "reported", "inferred"]).default("reported"), cliente_id: z.string().uuid().optional(), projeto_id: z.string().uuid().optional(), substitui_id: z.string().uuid().optional(),
    }),
    run: async ({ tx, actor, conversationId }, i) => {
      const m = await addMemory(tx, actor, {
        scope: i.escopo, content: i.conteudo, source: i.origem, sourceRef: conversationId ? `conversa:${conversationId}` : null, confidence: i.confiabilidade,
        subjectType: i.cliente_id ? "company" : i.projeto_id ? "project" : null, subjectId: i.cliente_id ?? i.projeto_id ?? null, supersedesId: i.substitui_id,
      });
      return { registrada: true, memoria_id: m.id };
    },
  }),
];

// Usado por testes e pela tela de transparência do Jarvis.
export const CORE_TOOL_NAMES = coreTools.map((t) => t.name);
