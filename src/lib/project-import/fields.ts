import type { FieldKey } from "./types";

/**
 * Campos do cadastro de projetos que a importação sabe preencher, com os nomes de coluna mais comuns
 * nas planilhas de agência/produtora (já normalizados: minúsculos, sem acento).
 * `multi`: várias colunas podem alimentar o mesmo campo (os textos são juntados).
 */
export const IMPORT_FIELDS: Record<FieldKey, { label: string; required?: boolean; multi?: boolean; financial?: boolean; hint: string; synonyms: string[] }> = {
  name: {
    label: "Nome do projeto", required: true, hint: "nome/título do projeto, job, campanha ou trabalho",
    synonyms: ["projeto", "nome do projeto", "nome projeto", "titulo", "titulo do projeto", "job", "nome do job", "trabalho", "campanha", "demanda", "acao", "entrega principal", "nome"],
  },
  client: {
    label: "Cliente", required: true, hint: "empresa/marca para quem o trabalho é feito",
    synonyms: ["cliente", "nome do cliente", "empresa", "marca", "anunciante", "conta", "razao social", "contratante", "cliente final"],
  },
  owner: {
    label: "Responsável", hint: "pessoa da equipe responsável pelo projeto",
    synonyms: ["responsavel", "responsaveis", "resp", "gestor", "gestor do projeto", "gerente", "gerente de projeto", "owner", "atendimento", "lider", "coordenador", "coordenacao", "produtor responsavel", "account", "pm", "dono"],
  },
  description: {
    label: "Descrição / escopo", multi: true, hint: "descrição, escopo, briefing ou entregáveis",
    synonyms: ["descricao", "descricao do projeto", "escopo", "escopo do trabalho", "detalhes", "briefing", "entregaveis", "objetivo", "sobre", "servicos", "o que sera feito"],
  },
  startDate: {
    label: "Data de início", hint: "quando o trabalho começou ou vai começar",
    synonyms: ["inicio", "data de inicio", "data inicio", "data inicial", "start", "comeco", "abertura", "data de abertura", "data do pedido", "data de entrada", "entrada", "kickoff"],
  },
  dueDate: {
    label: "Prazo de entrega", hint: "prazo, data de entrega, data do evento",
    synonyms: ["prazo", "prazo de entrega", "entrega", "data de entrega", "data entrega", "deadline", "previsao", "previsao de entrega", "data final", "termino", "data de termino", "fim", "data do evento", "data evento", "vencimento", "data"],
  },
  status: {
    label: "Status", hint: "situação atual (em andamento, pausado, concluído…)",
    synonyms: ["status", "situacao", "andamento", "status atual", "etapa atual", "fase atual", "fase", "estagio", "estado", "progresso", "percentual"],
  },
  businessLine: {
    label: "Área / tipo de serviço", hint: "marketing, audiovisual, eventos, mídia ou tecnologia",
    synonyms: ["tipo", "tipo de servico", "tipo de projeto", "area", "servico", "linha", "linha de negocio", "frente", "categoria", "departamento", "setor", "modalidade", "unidade"],
  },
  value: {
    label: "Valor contratado", financial: true, hint: "valor do contrato/projeto em reais",
    synonyms: ["valor", "valor total", "valor do contrato", "valor contratado", "valor do projeto", "valor fechado", "preco", "orcamento", "orcamento aprovado", "receita", "faturamento", "total", "fee", "investimento", "ticket", "valor r"],
  },
  activities: {
    label: "Etapas / atividades", multi: true, hint: "lista de etapas ou atividades (vira tarefas)",
    synonyms: ["etapas", "atividades", "tarefas", "checklist", "proximos passos", "acoes", "cronograma", "entregas", "to do", "todo", "passos"],
  },
  pending: {
    label: "Pendências", multi: true, hint: "o que está pendente (vira tarefas)",
    synonyms: ["pendencias", "pendencia", "pendente", "pendentes", "bloqueios", "impedimentos", "aguardando", "falta"],
  },
  suppliers: {
    label: "Fornecedores", multi: true, hint: "fornecedores, parceiros ou freelancers envolvidos",
    synonyms: ["fornecedor", "fornecedores", "parceiros", "parceiro", "terceiros", "freelancer", "freelancers", "freela", "prestadores", "prestador"],
  },
  notes: {
    label: "Observações", multi: true, hint: "observações, comentários e anotações",
    synonyms: ["observacoes", "observacao", "obs", "comentarios", "comentario", "notas", "anotacoes", "historico", "informacoes", "info", "detalhes adicionais"],
  },
};

export const FIELD_KEYS = Object.keys(IMPORT_FIELDS) as FieldKey[];
export const REQUIRED_FIELDS = FIELD_KEYS.filter((k) => IMPORT_FIELDS[k].required);
