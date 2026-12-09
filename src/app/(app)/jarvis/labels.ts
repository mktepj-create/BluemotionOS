/** Nomes amigáveis das ferramentas e agentes, mostrados ao usuário quando o Jarvis trabalha. */
export const TOOL_LABELS: Record<string, string> = {
  resumo_operacao: "Consultou o resumo da operação", buscar_cliente: "Buscou clientes", ficha_cliente: "Abriu a ficha do cliente", criar_cliente: "Cadastrou cliente",
  registrar_atividade: "Registrou no histórico", consultar_funil: "Consultou o funil", oportunidades_paradas: "Verificou oportunidades paradas", criar_oportunidade: "Abriu oportunidade",
  mover_oportunidade: "Moveu oportunidade", listar_servicos: "Consultou o catálogo", consultar_propostas: "Consultou propostas", detalhar_proposta: "Abriu proposta",
  criar_proposta: "Preparou proposta (rascunho)", enviar_proposta_para_aprovacao: "Enviou proposta para aprovação", registrar_envio_proposta: "Registrou envio da proposta",
  registrar_decisao_cliente: "Registrou decisão do cliente", consultar_projetos: "Consultou projetos", detalhar_projeto: "Abriu projeto", criar_projeto: "Criou projeto",
  listar_tarefas: "Consultou tarefas", criar_tarefa: "Criou tarefa", atualizar_tarefa: "Atualizou tarefa", carga_da_equipe: "Verificou a carga da equipe",
  aprovacoes_pendentes: "Consultou aprovações", buscar_memoria: "Consultou a memória", registrar_memoria: "Registrou na memória", consultar_agenda: "Consultou a agenda (Outlook)",
  criar_compromisso_agenda: "Criou compromisso na agenda", agendar_reuniao_com_participantes: "Preparou convite de reunião", buscar_emails: "Pesquisou e-mails",
  criar_rascunho_email: "Criou rascunho de e-mail", enviar_email: "Preparou envio de e-mail", buscar_documentos: "Pesquisou documentos (OneDrive/SharePoint)",
};
export const AGENT_LABELS: Record<string, string> = {
  jarvis: "Jarvis", ceo: "Agente CEO", comercial: "Agente Comercial", marketing: "Agente de Marketing", audiovisual: "Agente Audiovisual", eventos: "Agente de Eventos",
  financeiro: "Agente Financeiro", operacoes: "Agente de Operações", compras: "Agente de Compras", mercado: "Agente de Mercado", controladoria: "Agente de Controladoria",
};
export const STEP_STATUS: Record<string, string> = { success: "", error: "falhou", denied: "sem permissão", pending_approval: "aguardando aprovação", invalid: "dados inválidos" };

export function describeStep(s: { agent: string; tool: string; status: string }) {
  if (s.tool.startsWith("acionar_agente:")) return `Acionou o ${AGENT_LABELS[s.tool.split(":")[1]] ?? s.tool.split(":")[1]}`;
  const base = TOOL_LABELS[s.tool] ?? s.tool;
  const who = s.agent !== "jarvis" ? ` · ${AGENT_LABELS[s.agent] ?? s.agent}` : "";
  return `${base}${who}${STEP_STATUS[s.status] ? ` — ${STEP_STATUS[s.status]}` : ""}`;
}
