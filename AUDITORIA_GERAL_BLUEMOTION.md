# Auditoria geral — Bluemotion e ambiente de desenvolvimento

**Data:** 09/12/2026 · **Responsável:** Claude (desenvolvimento do BLUEMOTION OS) · **Versão:** 1.0

Esta auditoria registra **somente o que foi encontrado**. Onde não há informação, isso está dito, e a pergunta correspondente está na seção 10. Nenhum dado da empresa foi inventado nem carregado no sistema.

**Fontes consultadas**

| Fonte | O que trouxe |
|---|---|
| Prompt mestre do projeto | Modelo de negócio, frentes, uso de Microsoft 365 Business Premium, Canva e Adobe, orçamento de até R$ 1.000/mês |
| Histórico de trabalho do Nattan em conversas anteriores | Pacotes oficiais, landing page, prospecção B2B, contratos, outros projetos internos |
| Google Drive (leitura, 09/12/2026) | Planilhas operacionais, orçamento de evento, contratos, pastas de vídeo |
| Ambiente de desenvolvimento | Ferramentas, rede e limitações reais |

---

## 1. Situação atual

### 1.1 A empresa
- A Bluemotion é a frente de **marketing, audiovisual, eventos, mídia e tecnologia** do Grupoepj (Sumaré-SP). As outras empresas do grupo são É Pra Já, EPJ It's For Now, É Pra Já TV, EPJ Service e EPJ Art & Developer.
- **Pacotes audiovisuais oficiais:** Blue Start (4 h de captação), Blue Flow (8 h) e Blue Motion (2 diárias de 8 h). A regra é não exibir valores no site. Os três já estão no catálogo do sistema, sem preço.
- **Contratos.** O contrato mensal com a Doctor Prime (marketing, audiovisual e tráfego pago) tem como contratada a **Anselmo Comércio, Serviços e Produtora de Vídeos (EPJ Art & Developer)**, e não uma razão social "Bluemotion". → **Quem fatura importa para o financeiro** (ver seção 10).
- **Frentes ativas, segundo os arquivos:** vídeo e foto avulsos, cobertura de eventos, cursos e podcast para cliente, produção e estrutura de evento (som, luz, cenografia, mobiliário, DJ, equipe técnica), participação em feira (APAS 2026), credenciamento e totens interativos.
- **Clientes que aparecem nos arquivos de 2026:** MOVVI, Porsche BEXP, RAD ROUTES, InfoMarket, JKS, Doctor Prime / Doctor Saúde da Família e o próprio Grupo EPJ. Ficam apenas listados aqui: entram no sistema pela migração com aprovação (seção 9).

### 1.2 Como a operação é controlada hoje

| Controle | Onde está | O que faz | Equivalente no BLUEMOTION OS |
|---|---|---|---|
| `Controle_Videomaker_Bluemotion` | Google Sheets | Trabalhos do videomaker/fotógrafo: data, cliente, pacote, entregas, local, status (Agendado → Captado → Em edição → Entregue / Cancelado), valor, previsão e data de pagamento, forma, "Conferido" | Projetos/tarefas de audiovisual (pronto) + contas a pagar a prestador (Fase 4/financeiro) |
| `BlueMotion` (planilha) | Google Sheets | Entregas pendentes por cliente (Captado / Edição / Finalizado), agenda de eventos e reuniões | Projetos, tarefas e painel "Precisa de você agora" (pronto); agenda (Outlook, pendente de credenciais) |
| `orcamento_porsche_bexp_…_bluemotion_ajustado` | Google Docs | Orçamento de evento por **ambiente** (Loja 01, Loja 02) e **categoria** (som, iluminação, equipe, DJ, cenografia, mobiliário, logística), com quantidade, **unidade** e preço unitário; "Opção 01" | Propostas com seções, unidade e subtotais (pronto); opções lado a lado no roadmap |
| `Planilha de custos APAS` | Google Sheets (conta bluemotion.mkt) | Custos de feira por demanda, fornecedor, valor, prazo e "pago" | Custos de projeto e compras (Fase 4) |
| Contratos (PDF) | Google Drive | Contrato Bluemotion × Doctor Saúde da Família | Documentos vinculados ao cliente (Fase 3, armazenamento) |
| Prospecção B2B | Planilha Excel + apresentação (fora deste ambiente) | 60+ empresas da RMC pesquisadas, funil comercial | Importação para o CRM (seção 9) |
| Plataforma de fornecedores e pagamentos | Sistema próprio em construção, compartilhado com o financeiro | Fornecedores, aprovação de despesas, comprovantes | **Decisão pendente:** integrar ou absorver (seção 10) |
| "Meu Assessor IA" | Projeto próprio em andamento | Assistente pessoal e empresarial via WhatsApp | Sobreposição com o Jarvis (seção 10) |
| Comunicação com o financeiro | WhatsApp e conversas | Pedidos e confirmações de pagamento | Central de aprovações e notificações (pronto) |

### 1.3 Ferramentas existentes
- **Microsoft 365 Business Premium** (informado no prompt). Não foi possível verificar o tenant: não há credenciais e este ambiente não alcança `graph.microsoft.com`.
- **Google Drive / Gmail pessoais** (`ia.grupoej@gmail.com`, `bluemotion.mkt@gmail.com`): é onde estão de fato as planilhas, os contratos e os brutos de vídeo (arquivos de 0,4 a 1,9 GB).
- **Canva e Adobe:** informados no prompt. Plano e licenças ainda não verificados.
- **Instagram** @bluemotion.epj e landing page própria.
- **Hospedagem já usada pelo Nattan:** Railway. Os créditos acabaram, então a escolha de hospedagem depende de autorização de custo.

---

## 2. Ambiente de desenvolvimento (auditoria técnica)

| Item | Encontrado |
|---|---|
| Sistema | Ubuntu 24.04.5, 2 vCPU, 7,8 GB RAM |
| Ferramentas | Node 22.23.5, npm 10.9.9, Git 2.43, PostgreSQL 16.15, Docker 29.10.1, Google Chrome 158 (para testes) |
| Rede | Saída por lista de permissões: registro npm e GitHub liberados; **Docker Hub e `graph.microsoft.com` bloqueados**; `api.anthropic.com` alcançável, mas sem chave |
| Consequência | Tudo que depende só de código foi construído e testado de verdade aqui. A imagem Docker e as chamadas reais ao Microsoft Graph precisam ser validadas no ambiente de homologação |

---

## 3. Processos identificados
1. **Comercial:** contato (indicação, Instagram, prospecção ativa) → reunião/briefing → orçamento em documento → negociação → contrato em PDF.
2. **Audiovisual:** agendamento → captação → edição → entrega por link → pagamento ao videomaker/fotógrafo em PIX, com conferência entre as partes.
3. **Eventos:** orçamento por ambiente e categoria → contratação de fornecedores e equipe técnica → montagem/operação/desmontagem → controle de custos por fornecedor e prazo de pagamento.
4. **Financeiro:** planilhas por assunto, mais o alinhamento com o financeiro por WhatsApp e a plataforma de fornecedores em construção.

## 4. Problemas encontrados
1. **Informação espalhada.** O mesmo cliente (por exemplo, RAD ROUTES ou BEXP) aparece em três planilhas diferentes, sem ligação entre orçamento, entrega e pagamento.
2. **Valores previstos e pagos misturados ao status operacional, sem trilha.** No controle do videomaker, nenhum dos 7 lançamentos de 2026 tinha "Pago em" preenchido na leitura de 09/12, embora a previsão fosse 15/10. Ou os pagamentos estão atrasados, ou a planilha deixou de ser atualizada; em qualquer dos casos, não há alerta.
3. **Margem não é medida.** O orçamento do evento tem preço de venda, e a planilha da APAS tem custo, mas nada liga os dois.
4. **Arquivos da empresa em contas pessoais do Gmail:** risco de continuidade (saída de pessoas, perda de acesso) e de LGPD. Isso também contradiz a premissa de usar SharePoint/OneDrive como fonte oficial de documentos.
5. **Dependência excessiva de uma pessoa:** orçamentos, controles e integrações passam pelo Nattan.
6. **Três iniciativas de sistema em paralelo** (plataforma de fornecedores, Meu Assessor IA e BLUEMOTION OS), com risco de dados duplicados.

## 5. Oportunidades de melhoria (e o que já foi feito)

| Oportunidade | Situação |
|---|---|
| Um registro único por cliente, ligando oportunidade → proposta → projeto → tarefas | **Pronto e testado** |
| Propostas com custo e margem por item, aprovação interna e PDF | **Pronto e testado** |
| Propostas no formato real da Bluemotion: **seções** (ambientes/categorias), **unidade por item** e **opções** | Seções, unidade e subtotais **prontos e testados** (Fase 2.1); opções lado a lado no roadmap |
| Alertas automáticos (tarefas atrasadas, propostas sem retorno, oportunidades paradas, resumo diário) | **Pronto e testado** (nível 1, só alerta) |
| Pipeline de produção audiovisual (Agendado → Captado → Em edição → Entregue) com pagamento ao prestador | Fase 4. Os status da planilha serão reaproveitados |
| Custos realizados por projeto e por fornecedor (planilha APAS) comparados ao orçado | Fase 4, junto com a decisão sobre o sistema financeiro |
| Documentos e brutos em armazenamento corporativo (SharePoint/OneDrive) com pastas por cliente e projeto | Fase 3, depois do registro do app no Entra ID |
| Jarvis consultando e criando registros com as permissões de quem pergunta | **Pronto e testado** com provedor simulado; falta a chave da API |

## 6. Integrações possíveis
Detalhes em `docs/INTEGRATIONS.md`. Resumo:
- **Microsoft 365 (Entra ID, Outlook, Calendário, OneDrive/SharePoint):** código pronto (OAuth com PKCE, token criptografado, ferramentas do Jarvis). Depende do registro do app pelo administrador global.
- **Google Drive:** é onde os arquivos estão hoje. Útil como **origem da migração**, mesmo que o destino final seja o SharePoint.
- **Canva, Adobe, Google Ads/Analytics/Perfil da Empresa, Meta, WhatsApp Business Platform, assinatura digital:** Fase 3. Cada uma exige app próprio, aprovação ou plano verificado.

## 7. Riscos

| Risco | Impacto | Tratamento |
|---|---|---|
| Sistema paralelo ao financeiro (e à plataforma de fornecedores) | Números divergentes | O BLUEMOTION OS ainda não tem financeiro realizado; a decisão de integrar ou absorver vem antes da Fase 4 |
| Custos de IA | Gasto sem controle | Limite mensal em dólar que bloqueia novas chamadas, custo por agente e por pessoa, interruptor geral |
| IA agindo além do permitido | Envio indevido, exclusões | Ferramentas filtradas pelas permissões do usuário; ações sensíveis vão para aprovação humana; tudo auditado |
| Dados pessoais (LGPD) | Multas, reputação | Base legal do contato, classificação da memória, perfis, auditoria (ver `docs/SECURITY.md`) |
| Arquivos em contas pessoais | Perda de acesso | Migrar para o armazenamento corporativo (Fase 3) |
| Ambiente sem acesso a Graph e Docker Hub | Integração e imagem não validadas aqui | Validar em homologação antes de produção (checklist em `docs/DEPLOYMENT.md`) |

## 8. Prioridades
1. Colocar o MVP em homologação (decisão de hospedagem e domínio).
2. Ativar o Jarvis (chave da API e limite de gasto aprovado).
3. Registrar o app no Entra ID (login Microsoft, Outlook, agenda e SharePoint).
4. ~~Ajustar propostas ao formato real (seções, unidade)~~ feito; falta "opções" lado a lado.
5. Migrar clientes, prospecção e trabalhos em andamento, com prévia e aprovação.
6. Decidir o financeiro (integrar ou absorver a plataforma de fornecedores) e então construir custos realizados e margem por projeto.

## 9. Plano de implantação
Fases e critérios de conclusão em `docs/ROADMAP.md`; situação atual em `STATUS_GERAL_BLUEMOTION_OS.md`. A migração segue o procedimento do prompt: backup → mapeamento de campos → validação → duplicidades → prévia → **aprovação** → importação → reconciliação → registro.

Fontes candidatas, todas com aprovação antes de importar: a planilha de prospecção B2B (CRM), `Controle_Videomaker_Bluemotion` (trabalhos e pagamentos), `BlueMotion` (entregas pendentes) e as fichas dos clientes ativos.

## 10. Informações que preciso de você

| # | Pergunta | Por que importa |
|---|---|---|
| 1 | Existe um CRM além da planilha de prospecção? | Define se o CRM do sistema é a fonte oficial ou se integra com outro |
| 2 | Qual é o sistema financeiro atual? A **plataforma de fornecedores e pagamentos** deve ser integrada ou absorvida pelo BLUEMOTION OS? | Evita financeiro paralelo |
| 3 | Por qual empresa/CNPJ a Bluemotion fatura (EPJ Art & Developer / Anselmo Comércio…)? | Notas, contratos e relatórios por empresa |
| 4 | Você tem acesso de **administrador global** do Microsoft 365 / Entra ID? | Necessário para registrar o app e dar o consentimento |
| 5 | O SharePoint já está organizado? Os arquivos devem sair do Google Drive para lá? | Define a fonte oficial de documentos |
| 6 | Quem terá acesso inicialmente (nome, e-mail corporativo, perfil)? | Criação de usuários |
| 7 | Qual domínio usar (ex.: `os.bluemotion…`)? | HTTPS, redirect OAuth, cookies |
| 8 | Quais integrações ativar primeiro? | Ordem da Fase 3 |
| 9 | Autoriza a hospedagem e o gasto de IA propostos em `docs/CUSTOS.md`? | Nenhum serviço pago foi contratado |
| 10 | O "Meu Assessor IA" continua separado ou vira o canal de WhatsApp do Jarvis? | Evita dois assistentes com memórias diferentes |
