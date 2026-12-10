# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) · versões [SemVer](https://semver.org/lang/pt-BR/).

## [0.5.0] — 2026-12-10 — histórico financeiro realizado
### Adicionado
- **Histórico financeiro** (menu próprio, permissão `finance.view`): importa os CSVs gerados a partir da planilha de vendas da Bluemotion (set/2025 a dez/2026) e mostra o desempenho realizado.
  - **Panorama** por ano ou período todo: faturamento com NF, recebido, a receber, sem confirmação de recebimento, previsto sem NF, custos, lucro bruto e margem, despesas gerais, ticket médio, evolução mês a mês, clientes com maior volume, despesas por categoria e projetos de maior e menor valor.
  - **Projetos**: cada projeto histórico vira um projeto do sistema (código BM-…), com cliente reaproveitado quando já existe; a ficha do projeto ganha o bloco "Histórico financeiro realizado" com os lançamentos (NF, vencimento, pagamento, status), tabelas de custo operacional, fornecedores e pontos de conferência.
  - **Sócios** (nova permissão `finance.view_partners`): Agnaldo e Cristiano mês a mês — participação, fixo, ajustes, total da planilha e registros de pagamento/saldo. A coluna "LIQUIDO" (set/2025–mai/2026) fica separada até confirmação.
  - **Despesas e ajustes**: folha, gasto fixo, deslocamento, estornos, multas e demais deduções, com o efeito em cada sócio.
  - **Conferência**: as inconsistências encontradas na planilha (duplicidades, fórmulas, estornos, informações ausentes), com gravidade e registro de quem conferiu, quando e o quê.
  - **Arquivos e importação**: envio de vários CSVs de uma vez, conferência completa antes de gravar (tudo ou nada), recusa de carga repetida, **desfazer carga** e consulta das abas auxiliares preservadas (folha, fluxo de caixa, aba "teste", equipamentos, pautas, conferência dos totais).
- Migração `0003_historico_financeiro` (tabelas `history_*`, `project_history` e coluna `projects.legacy_code`).
- Testes: `tests/unit/historico.test.ts` e `tests/integration/historico-financeiro.test.ts` (importação, separação faturado × recebido × previsto, permissões dos sócios, conferência, carga repetida, desfazer e reimportar).
### Segurança
- Os dados financeiros não ficam no repositório (`.gitignore` bloqueia `*.csv`); entram só pela tela, com permissão financeira e auditoria (`history.import`, `history.undo`, `history.issue_update`).
- Adicionado `.gitignore` (dependências, build e variáveis de ambiente).

## [0.4.0] — 2026-12-10 — importação inteligente de projetos
### Adicionado
- **Importar projetos** (menu próprio e atalho em Projetos): envio de CSV, Excel (.xlsx) e Excel antigo (.xls), por arrastar e soltar ou seleção no computador; planilha-modelo opcional.
- Leitura inteligente: encontra a aba e a linha do cabeçalho; reconhece as colunas pelo nome (dezenas de variações) e pelo conteúdo (datas, valores em R$, palavras de status, clientes e pessoas já cadastrados); datas, valores e status no padrão brasileiro; área do projeto pelo texto; etapas e pendências viram tarefas; o Jarvis sugere as colunas que sobrarem (se a IA estiver ativa).
- Conferência antes de importar: correspondência editável das colunas, campos obrigatórios faltando, colunas não reconhecidas, problemas por linha, duplicados (no sistema e na planilha), clientes existentes/novos/parecidos, correção manual de cada campo e exclusão de linhas.
- Importação usando as regras do cadastro (clientes, projetos, tarefas, permissões, auditoria), linha a linha, sem sobrescrever nada; resultado por linha; dados originais guardados e exibidos na ficha do projeto.
- Histórico de importações (arquivo, data e hora, usuário, projetos identificados, importados, pulados e com problemas) e aviso quando a mesma planilha já foi importada.
- Permissão `projects.import` (administrador automaticamente; Direção e Operações por padrão em instalações novas).
- Banco: `project_imports` e `project_import_rows` (migração `0002`, só adiciona tabelas).
### Alterado
- Menu: o item mais específico fica destacado (em "Importar projetos", não acende também "Projetos"). "Voz" saiu de "Próximos módulos".
- Testes de navegador em ordem explícita (Processo 1 primeiro, com o banco limpo).

## [0.3.1] — 2026-12-09
### Adicionado
- Botão **Interromper** (e tecla Esc) enquanto o Jarvis fala: para a fala na hora e volta a ouvir.
- Seletor **Voz do Jarvis** com as vozes em português do Brasil do navegador; a escolha fica salva no navegador e toca uma amostra.
### Corrigido
- Escolha automática da voz: vozes neurais ("Natural"/"Online", como no Edge) e a do Google vêm antes das vozes locais do Windows, que são as mais robóticas.

## [0.3.0] — 2026-12-09 — conversa por voz com o Jarvis
### Adicionado
- Botão de microfone no Jarvis: ouve em português do Brasil, envia a pergunta, responde falando e volta a ouvir; encerra sozinho quando a pessoa fica em silêncio. Tocar no microfone enquanto o Jarvis fala interrompe a fala. Sem escuta permanente.
- Leitura em voz sem a marcação do texto (negrito, listas, links, código) e em trechos curtos (evita o corte de falas longas no Chrome).
- Mensagens claras para microfone bloqueado, sem microfone ou sem internet; aviso para navegadores sem reconhecimento de voz.
- `ANTHROPIC_BASE_URL` opcional (testes locais ou proxy corporativo).
- Testes: `tests/unit/speech.test.ts` e `npm run test:e2e:voz` (navegador real, microfone/voz simulados, IA substituída por servidor local).
### Corrigido
- O chat do Jarvis não é mais remontado após cada resposta (a remontagem cortava a voz e as etapas detalhadas); só recomeça ao trocar de conversa.

## [0.2.1] — 2026-12-09
### Implantação
- Dockerfile reorganizado para a Railway (que não escolhe alvo): o estágio padrão `app` roda web, worker (`npm run worker`) e migrações (`npm run setup` como pré-deploy), só com dependências de produção.
- `tsx` e `dotenv` passaram a dependências de produção (worker e migrações em TypeScript).
- Arquivos estáticos copiados para dentro do servidor standalone no build.
- Passo a passo da Railway atualizado em `docs/DEPLOYMENT.md`.

## [0.2.0] — 2026-12-09 — propostas no formato da Bluemotion (Fase 2.1)

### Adicionado
- Itens de proposta com **seção** (ambiente/categoria, ex.: "Loja 01 — Som e iluminação", "Logística") e **unidade** (un., kit, prof., diária…), conforme os orçamentos reais da empresa.
- Subtotais por seção no editor, na ficha da proposta e no PDF; a unidade vem do catálogo; a nova versão preserva seções e unidades.
- Ferramenta `criar_proposta` do Jarvis 1.1 aceita `secao` e `unidade`.
- Migração `0001_proposal_sections` (duas colunas opcionais, sem impacto em propostas existentes).
- Testes: agrupamento, persistência, nova versão, PDF; E2E com seções.

## [0.1.0] — 2026-12-09 — primeira entrega funcional (MVP, Fases 1 e 2)

### Adicionado
- Fundação: Next.js 16, PostgreSQL 16 + Drizzle, migração inicial, bootstrap idempotente de dados de referência (perfis, departamentos, etapas do funil, políticas de aprovação, automações e pacotes Blue Start, Blue Flow e Blue Motion, sem preços).
- Autenticação com Argon2id, sessões com hash, expiração, bloqueio por tentativas, links de senha de uso único; login Microsoft (Entra ID) pronto para ser ativado.
- Permissões: 10 perfis, permissões por departamento e exceções individuais, editáveis na interface.
- Clientes e contatos, com ficha completa e deduplicação por CNPJ e nome.
- Comercial: funil em quadro (arrastar e soltar), oportunidades, histórico de atividades, motivo de perda obrigatório, etapas personalizáveis.
- Propostas: catálogo de serviços, custo e margem ao vivo, aprovação interna, PDF (sem custos), envio, aceite ou recusa, nova versão; o aceite fecha a oportunidade e converte o lead em cliente.
- Projetos a partir da proposta aceita, com equipe e valor contratado; tarefas com responsável, prazo, prioridade e carga por pessoa.
- Central de aprovações com execução transacional da ação aprovada.
- Jarvis: conversa com histórico, 33 ferramentas, 10 agentes, memória em 8 níveis, aprovação de ações sensíveis, idempotência, custos por pessoa, agente e modelo, limite mensal, interruptor.
- Automações (nível 1): propostas sem retorno, oportunidades paradas, próximas ações, tarefas atrasadas, projetos em risco, resumo diário; worker com pg-boss.
- Configurações: integrações, usuários, perfis, sistema, custos de IA, memória, auditoria.
- Testes: 36 automatizados (unitários e de integração com banco real) + 2 cenários E2E no navegador, com evidências.
- Docker (alvos `web` e `tools`), docker-compose e documentação completa.

### Alterado
- A cotação do dólar deixou de ter um valor padrão inventado; só é usada se for configurada.

### Corrigido
- Contato de oportunidade agora é validado contra o cliente.
- Link da notificação de tarefas atrasadas apontava para um filtro inexistente.
