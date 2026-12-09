/**
 * Catálogo das automações disponíveis. A lógica fica em runner.ts.
 * Nível de autonomia: 1 consultivo (só alerta/recomenda) · 2 preparatório · 3 execução autorizada · 4 supervisionada.
 * Todas as automações desta primeira versão são nível 1: identificam e notificam, sem alterar dados de negócio.
 */
export const AUTOMATION_DEFINITIONS = [
  {
    key: "comercial.proposta_sem_retorno", category: "Comercial", name: "Propostas sem retorno",
    description: "Avisa o responsável quando uma proposta enviada passa do prazo sem decisão do cliente.",
    scheduleCron: "0 9 * * 1-5", params: { days: 5 }, autonomyLevel: 1,
  },
  {
    key: "comercial.oportunidade_parada", category: "Comercial", name: "Oportunidades paradas",
    description: "Identifica oportunidades abertas sem movimentação nem atividade e sugere follow-up ao responsável.",
    scheduleCron: "0 9 * * 1", params: { days: 14 }, autonomyLevel: 1,
  },
  {
    key: "comercial.proxima_acao", category: "Comercial", name: "Próximas ações do dia",
    description: "Lembra cada responsável das próximas ações comerciais marcadas para hoje ou atrasadas.",
    scheduleCron: "30 8 * * 1-5", params: {}, autonomyLevel: 1,
  },
  {
    key: "operacoes.tarefas_atrasadas", category: "Operações", name: "Tarefas atrasadas",
    description: "Avisa o responsável (ou o dono do projeto, se a tarefa estiver sem responsável) sobre tarefas vencidas.",
    scheduleCron: "0 8 * * 1-5", params: {}, autonomyLevel: 1,
  },
  {
    key: "operacoes.projetos_em_risco", category: "Operações", name: "Projetos em risco de atraso",
    description: "Alerta o responsável quando o projeto vence em até N dias e ainda tem tarefas abertas, ou já passou do prazo.",
    scheduleCron: "15 8 * * 1-5", params: { days: 3 }, autonomyLevel: 1,
  },
  {
    key: "direcao.resumo_diario", category: "Direção", name: "Resumo diário da operação",
    description: "Todas as manhãs prepara um resumo com dados reais (tarefas atrasadas, propostas aguardando, aprovações, projetos em risco) para a direção.",
    scheduleCron: "0 7 * * 1-5", params: {}, autonomyLevel: 1,
  },
] as const;

export type AutomationKey = (typeof AUTOMATION_DEFINITIONS)[number]["key"];
