# Banco de dados

PostgreSQL 16 · Drizzle ORM · esquema em `src/server/db/schema.ts` · migrações SQL em `drizzle/`.

## Convenções
- **IDs:** UUID gerado pelo banco (`gen_random_uuid()`). Propostas, oportunidades e projetos também têm **número sequencial** legível (#12).
- **Dinheiro:** inteiros em **centavos** (`bigint`). Nunca ponto flutuante.
- **Exclusão lógica:** `deleted_at` nas entidades de negócio. Nada some de verdade sem rastro.
- **Auditoria:** toda escrita relevante grava em `audit_log` quem fez (pessoa, Jarvis, automação ou sistema, e qual agente), o quê, quando, o IP, o antes e o depois, com campos sensíveis removidos.
- **Origem do registro:** `created_via` (manual, jarvis, automation, import, integration).
- **Previsto × realizado:** os valores de proposta e o "valor contratado" do projeto são **previstos**. O realizado virá do módulo financeiro ou da integração, em tabelas próprias. Os dois nunca são misturados.

## Entidades (fase atual)

| Grupo | Tabelas | Observações |
|---|---|---|
| Identidade e acesso | `users`, `roles`, `role_permissions`, `departments`, `department_permissions`, `user_permission_overrides`, `sessions`, `password_reset_tokens` | E-mail único sem diferenciar maiúsculas; vínculo com Entra ID (`entra_object_id`); bloqueio por tentativas |
| Auditoria | `audit_log` | Índices por entidade, data e autor |
| Comercial | `companies`, `contacts`, `pipeline_stages`, `opportunities`, `activities` | Deduplicação por **CNPJ** e por **nome normalizado** (índices únicos parciais); base legal LGPD no contato; busca textual |
| Catálogo | `services` | Preço e custo de referência opcionais |
| Propostas | `proposals`, `proposal_items` (com seção e unidade) | Status: rascunho → aguardando aprovação → aprovada → enviada → aceita/recusada/expirada/cancelada |
| Execução | `projects`, `project_members`, `tasks` | Um projeto por proposta aceita (índice único); tarefas com prioridade, prazo e responsável |
| Aprovações | `approval_policies`, `approvals` | Política por tipo de ação, limite de valor para dispensa, idempotência |
| IA | `ai_conversations`, `ai_messages`, `ai_tool_executions`, `ai_usage`, `ai_memory` | Uso em micro-dólares; memória com origem, confiabilidade, classificação e substituição |
| Automações | `automations`, `automation_runs`, `notifications` | Notificação com chave de deduplicação |
| Integrações | `integration_connections`, `oauth_states` | Tokens **criptografados** (AES-256-GCM) |
| Configuração | `settings` | Interruptores gerais |
| Histórico financeiro (realizado) | `history_imports`, `project_history`, `history_billings`, `history_cost_items`, `history_adjustments`, `history_partner_entries`, `history_issues`, `history_reference_rows`; coluna `projects.legacy_code` | Carga dos CSVs da planilha de vendas. Lançamentos com status de recebimento (recebido, a receber, sem confirmação, previsto, orçamento), custos, despesas gerais, registros dos sócios e inconsistências, cada valor com a origem (aba e linha). Separado do valor contratado (previsto). Uma carga pode ser desfeita (`status = undone`) |
| Importação de projetos | `project_imports`, `project_import_rows` | Rascunho em conferência (planilha lida, colunas, correções) e histórico; resultado e **dados originais** de cada linha. A planilha inteira é apagada ao concluir ou descartar |

Relacionamentos principais: `company 1—N contacts / opportunities / proposals / projects / activities`; `opportunity 1—N proposals`; `proposal 1—1 project`; `project 1—N tasks / members`; `approval → entidade (tipo + id)`.

## Próximas entidades (roadmap)
Contratos e documentos; campanhas e calendário editorial; produções e gravações; eventos (cronograma, checklist, equipe); equipamentos, reservas (com restrição de sobreposição via `EXCLUDE USING gist`), manutenção e logística; pontos de mídia e inserções; fornecedores, cotações e pedidos; contas a pagar/receber, centros de custo e notas fiscais (ou integração com o sistema atual).

Os itens de proposta já têm **seção** e **unidade** (migração `0001`), refletindo os orçamentos reais da Bluemotion. **Opções** lado a lado estão no roadmap.

## Comandos
```bash
npm run db:generate   # gera nova migração a partir do schema.ts (revise o SQL!)
npm run db:migrate    # aplica migrações pendentes
npm run db:bootstrap  # dados de referência (perfis, etapas, políticas, automações, pacotes) + 1º admin
npm run setup         # migrate + bootstrap
```
O bootstrap é **idempotente** e não sobrescreve personalizações (etapas, permissões editadas).

## Backups
- **Produção:** backup diário automático do provedor (PostgreSQL gerenciado) **e** `pg_dump` diário para um armazenamento separado, com retenção de 30 dias. Ver `DEPLOYMENT.md`.
- **Teste de restauração:** mensal, em homologação.
- **Antes de toda migração e de toda importação:** `pg_dump` manual (o procedimento de migração exige).
