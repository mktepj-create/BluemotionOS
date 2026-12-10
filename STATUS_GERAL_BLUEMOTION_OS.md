# STATUS GERAL — BLUEMOTION OS

**Atualizado em:** 09/12/2026 · **Versão:** 0.2.0 (MVP — Fases 1, 2 e 2.1 parcial) · **Repositório:** Git local, 6 commits

## Resumo
O núcleo do MVP **funciona e está testado de ponta a ponta no navegador**: receber um lead, cadastrar o cliente, organizar a oportunidade, preparar a proposta com margem, aprovar, registrar envio e aceite, criar o projeto e organizar as tarefas da equipe, com painel, automações, notificações e auditoria. O Jarvis está pronto e testado com um provedor simulado; para responder de verdade, falta só a chave da API. A integração Microsoft 365 está pronta no código e aguarda o registro do aplicativo pelo administrador.

## O que foi planejado
Os 7 passos da "primeira missão" e as Fases 1 e 2 do roadmap, com base pronta para Jarvis, agentes e automações (Fases 5 e 6). Detalhes em `docs/ROADMAP.md`.

## O que foi desenvolvido e testado

| Item do MVP (prompt §39) | Situação | Evidência |
|---|---|---|
| 1. Login | ✅ funcionando | `auth.test.ts`, E2E |
| 2. Controle de permissões | ✅ funcionando | `rbac.test.ts`, E2E `permissoes.spec.ts` |
| 3. Dashboard | ✅ funcionando (dados reais, filtros por período) | E2E capturas 01 e 06 |
| 4. Cadastro de clientes | ✅ funcionando (ficha completa, deduplicação) | E2E passos 2–3 |
| 5. CRM | ✅ funcionando (funil, atividades, etapas personalizáveis) | E2E passo 4 |
| 6. Oportunidades | ✅ funcionando | E2E passo 4 |
| 7. Propostas | ✅ funcionando (seções e unidade como nos orçamentos reais, custo, margem, aprovação, PDF, envio, aceite) | E2E passos 5–7, `evidence/e2e/proposta-aprovada.pdf` |
| 8. Projetos | ✅ funcionando | E2E passo 8 |
| 9. Tarefas | ✅ funcionando | E2E passo 9 |
| 10. Integração inicial com Outlook | 🟡 código e testes de lógica prontos — **depende de credenciais** | `microsoft-oauth.test.ts` |
| 11. Integração inicial com SharePoint | 🟡 idem | idem |
| 12. Jarvis por texto | 🟡 pronto e testado com provedor simulado — **depende da chave da API** | `processo5-jarvis.test.ts`, E2E captura 07 |
| 13. Consulta de informações reais | ✅ ferramentas leem o banco com as permissões do usuário | `processo5-jarvis.test.ts` |
| 14. Criação de tarefas por comando | ✅ ferramenta `criar_tarefa` (idempotente) testada | idem |
| 15. Histórico de ações | ✅ auditoria completa + tela | E2E passo 10 |
| 16. Registro de aprovações | ✅ central de aprovações transacional | E2E passo 6 |
| 17. Primeiras automações | ✅ 6 automações nível 1 + worker | `automations.test.ts`, E2E passo 10 |

Testes: **38/38** automatizados + **2/2** E2E no navegador; build de produção ok; servidor de produção testado (saúde e cabeçalhos de segurança); `npm audit` sem vulnerabilidades.

## O que está pendente
- **Fase 2.1 (restante):** opções lado a lado na mesma proposta; importação de dados com prévia e aprovação.
- **Voz:** conversa por voz no navegador entregue na 0.3.0 (Chrome, Edge e Safari). Aparelho dedicado (Alexa ou caixa "Hey Jarvis") ainda não iniciado.
- **Fases 3 a 7:** demais integrações, módulos de audiovisual, eventos, equipamentos, mídia, marketing, compras e financeiro, automações de níveis 2 a 4, homologação e produção (`docs/ROADMAP.md`).
- Testes dos processos 2 (evento), 3 (audiovisual) e 4 (financeiro), que dependem da Fase 4.

## O que depende da sua autorização
1. **Hospedagem** (proposta: Railway, produção + homologação ≈ US$ 25/mês) — `docs/CUSTOS.md`.
2. **Gasto de IA** (proposta: limite inicial de US$ 100/mês, bloqueio automático ao atingir).
3. **Fonte oficial de documentos** (Google Drive atual × SharePoint) e migração dos arquivos.
4. **Financeiro:** integrar ou absorver a plataforma de fornecedores e pagamentos.

## O que depende de credenciais
| Credencial | Quem providencia | Onde entra |
|---|---|---|
| `ANTHROPIC_API_KEY` (console da Anthropic, com limite de gasto) | Direção | Servidor |
| Registro do app no Entra ID: `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` | Administrador global do M365 | Servidor (passo a passo em `docs/INTEGRATIONS.md`) |
| Domínio do sistema | Direção / TI | DNS + `APP_URL` |
| E-mails e perfis dos primeiros usuários | Direção | Configurações › Usuários |

## Problemas encontrados
- O ambiente de desenvolvimento **bloqueia o Docker Hub e o `graph.microsoft.com`**. A imagem Docker e as chamadas reais ao Microsoft Graph ficam para validar em homologação (checklist em `docs/DEPLOYMENT.md`). O mesmo artefato que a imagem roda (servidor standalone) foi testado aqui.
- **Os arquivos da empresa estão em contas Gmail pessoais**, contrariando a premissa de usar SharePoint (ver auditoria).
- Os orçamentos reais têm **opções** (Opção 01/02) que hoje são feitas como "Nova versão" da proposta.

## Próximas etapas
1. Você responde às 10 perguntas da auditoria (§10) e autoriza hospedagem e limite de IA.
2. Homologação no ar + chave da API → teste do Jarvis com os 12 comandos do prompt.
3. Registro do app Microsoft → teste real de Outlook, agenda e SharePoint.
4. Fase 2.1 restante: importação aprovada dos dados atuais (prospecção, clientes, entregas pendentes) e opções na proposta.
5. Fase 4, começando por **Audiovisual** e **Eventos** (os dois processos com mais planilhas hoje), depois Equipamentos e Financeiro.

## Produção na Railway (09/12/2026)
- Site no ar em `bluemotionos-production.up.railway.app` (serviço web + PostgreSQL), com pré-deploy `npm run setup` e verificação em `/api/health`.
- Pendente: serviço **worker** (automações), repositório do GitHub como **privado**, troca da chave da Anthropic exposta em print, troca da senha inicial do administrador.
- Conversa por voz (0.3.0): testada no navegador com microfone e voz simulados e IA substituída por um servidor local; falta o teste com microfone real e a chave real em produção.

## Importação inteligente de projetos (0.4.0 — 10/12/2026)
- **Funcionando e testado**: envio de CSV/XLSX/XLS (arrastar e soltar ou seletor), reconhecimento de cabeçalho, aba e colunas (nome e conteúdo), conferência editável, duplicados, clientes novos/existentes, importação com tarefas, resultado por linha, dados originais na ficha do projeto, histórico, permissões e auditoria. 66 testes unitários/integração e 5 de navegador passando; leitura do Excel conferida também no servidor standalone.
- **Sugestão do Jarvis para colunas não reconhecidas**: testada com IA simulada; em produção depende da chave da Anthropic (já configurada).
- **Atenção**: `npm audit` aponta 1 alerta alto na biblioteca de Excel (SheetJS 0.18.5, sem correção no npm). Mitigado com leitura numa thread isolada, limites de tamanho/tempo e permissão própria; a correção definitiva é usar a versão 0.20.3 do site do SheetJS (ver `docs/SECURITY.md`).
- **Próximo passo natural**: reaproveitar o mesmo motor para importar leads (prospecção B2B) e clientes.


## Histórico financeiro realizado (0.5.0 — 10/12/2026)
- **Funcionando e testado**: importação dos CSVs do histórico (66 projetos, 171 lançamentos, 367 itens de custo, 42 despesas/ajustes, 146 registros de sócios e 62 pontos de conferência da planilha de vendas set/2025–dez/2026), panorama anual, projetos, sócios, despesas, conferência, desfazer carga. 72 testes unitários/integração passando; telas conferidas no navegador com os dados reais.
- **Para carregar em produção**: depois do deploy, entrar como administrador em **Histórico financeiro › Arquivos e importação** e enviar os 15 CSVs de uma vez. Os arquivos **não** vão para o GitHub (o repositório está público).
- **Pendências de negócio**: confirmar o significado da coluna "LIQUIDO" (set/2025–mai/2026) e conferir os 10 pontos de gravidade alta na aba Conferência.
- **Atenção**: o repositório do GitHub continua **público**; recomendo torná-lo privado.
