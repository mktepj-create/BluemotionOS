# Arquitetura do BLUEMOTION OS

## 1. Visão geral

```
                 Navegador (computador, tablet, celular)
                                │  HTTPS
┌───────────────────────────────▼────────────────────────────────────┐
│  Aplicação web — Next.js 16 (App Router, Server Components)        │
│  ┌───────────────┐  ┌──────────────────────┐  ┌──────────────────┐ │
│  │ Telas (React) │→ │ Ações de servidor /   │→ │ Módulos de       │ │
│  │ por módulo    │  │ rotas de API          │  │ domínio          │ │
│  └───────────────┘  └──────────────────────┘  │ (clientes, CRM,  │ │
│                                                │ propostas, …)    │ │
│  ┌──────────────────────────────────────────┐  │  assertCan() +   │ │
│  │ Jarvis: orquestrador → agentes →          │→ │  auditoria em    │ │
│  │ ferramentas (mesmas regras do domínio)    │  │  toda escrita    │ │
│  │ Camada de provedores (Claude / OpenAI)    │  └────────┬─────────┘ │
│  └──────────────────────────────────────────┘           │           │
└─────────────────────────────────────────────────────────┼───────────┘
                                                          │
┌───────────────────────┐        ┌────────────────────────▼──────────┐
│ Worker (Node)         │◄──────►│ PostgreSQL 16                     │
│ automações agendadas  │ fila   │ dados, auditoria, sessões, fila   │
│ (pg-boss), manutenção │ pg-boss│ (pg-boss), memória do Jarvis      │
└───────────────────────┘        └───────────────────────────────────┘
        Integrações externas (OAuth por usuário): Microsoft Graph · futuras: Canva, Google, Meta, WhatsApp
```

**Estilo:** monólito modular, com duas unidades de execução (web e worker) e um banco. Cada domínio fica em `src/server/modules/*`, recebe um `Actor` (quem age) e verifica as permissões dele. As telas, o Jarvis, as automações e as futuras APIs passam pelas mesmas funções. Não existe um "atalho" com regras diferentes.

## 2. Decisões e alternativas

| Decisão | Escolha | Alternativas avaliadas | Por quê |
|---|---|---|---|
| Estilo | **Monólito modular** + worker | Microsserviços; BaaS (Supabase/Firebase) | Equipe pequena, um deploy, transações simples entre módulos. Módulos isolados por pasta permitem separar serviços no futuro sem reescrever. BaaS traria dependência de fornecedor e regras de acesso espalhadas |
| Front + back | **Next.js 16 + React 19 + TypeScript** | Next + NestJS separado; SPA + API | Um único código tipado de ponta a ponta. Server Components e Server Actions reduzem a API pública e o código repetido. NestJS dobraria deploys e camadas sem ganho nesta escala |
| Banco | **PostgreSQL 16** | MySQL; MongoDB | Relacional (cliente → proposta → projeto → financeiro), transações, busca textual em português, JSONB para auditoria e mensagens de IA |
| ORM | **Drizzle ORM** + migrações SQL versionadas | Prisma | Drizzle não tem motor binário, gera SQL legível e revisável (`drizzle/*.sql`), lida bem com transações e índices parciais, e funciona igual em testes e produção. O Prisma estava em versão RC (8.0) quando o projeto começou |
| Valores | **Centavos inteiros** (`bigint`) | `numeric`/`float` | Sem erro de arredondamento em totais e margens |
| Autenticação | **Própria**: Argon2id + sessões no banco + **Entra ID (OIDC/PKCE)** opcional | Auth.js; serviço externo | Controle total de bloqueio, expiração, auditoria e da vinculação com contas Microsoft já cadastradas, sem dependência paga |
| Autorização | **RBAC**: perfil + departamento + exceções individuais (negação prevalece) | ACL por registro | Cobre os perfis pedidos, com regras de dono para oportunidades e tarefas |
| Filas e agendamentos | **pg-boss** (no próprio PostgreSQL) | Redis + BullMQ; cron do servidor | Sem serviço extra nem custo; retentativas, cron com fuso de São Paulo e histórico |
| IA | **Camada própria de provedores** (Anthropic e OpenAI via HTTP oficial) | SDKs acoplados; frameworks de agentes | Troca de modelo por configuração; registro de uso e custo em um único ponto; fallback entre provedores |
| Ferramentas do Jarvis | **Registro interno de ferramentas** (Zod → JSON Schema) | Servidor MCP desde já | As ferramentas rodam no mesmo processo, com a transação e as permissões do usuário. O MCP agrega valor para **clientes externos** (Claude Desktop, outros agentes); um adaptador MCP que exponha o mesmo registro está previsto no roadmap |
| PDF | **pdfkit** no servidor | Navegador headless | Leve, sem Chrome no servidor |
| Logs | **pino** (JSON) | — | Pronto para qualquer coletor de logs |
| Implantação | **Docker** (alvo padrão `app` — web, worker e migrações — e alvo enxuto `web`) + `output: standalone` | Plataforma específica | Roda em qualquer provedor (Railway, VPS, Azure) |

## 3. Estrutura de pastas

```
src/
  app/                 telas e rotas (Next.js App Router)
    (auth)/            login e redefinição de senha
    (app)/             área autenticada: visão geral, jarvis, comercial, clientes, propostas,
                       projetos, tarefas, aprovações, automações, notificações, configurações
    api/               saúde, OAuth Microsoft
  components/          componentes de interface (ui.tsx, formulários, shell, RichText)
  lib/                 funções puras compartilhadas entre servidor e navegador (formatação, totais)
  server/
    auth/              senhas, sessões, permissões (catálogo), RBAC
    db/                esquema, cliente, migração, bootstrap de dados de referência
    modules/           domínio: companies, crm, proposals, projects, approvals, users, memory…
    ai/                jarvis (orquestrador), router (provedores, custo, orçamento), agents, tools, providers
    automations/       catálogo e executor das automações
    integrations/      microsoft (OAuth + Graph)
    web/               sessão HTTP, wrapper de ações, limite de requisições
  worker/              processo de automações (pg-boss)
drizzle/               migrações SQL versionadas
tests/                 unit, integration (banco real) e e2e (navegador)
docs/                  documentação
```

## 4. Fluxo de uma ação

1. A tela chama uma **ação de servidor** (`app/(app)/*/actions.ts`).
2. `runAction` obtém a sessão, monta o `Actor` com as permissões **efetivas** (lidas a cada requisição) e trata os erros.
3. A função de domínio valida a entrada (Zod), checa a permissão (`assertCan`), grava em **transação** e registra a **auditoria** (antes/depois, sem segredos).
4. `revalidatePath` atualiza as telas.

## 5. Jarvis

- **Orquestrador** (`server/ai/jarvis.ts`): recebe a mensagem, carrega o histórico da conversa, envia ao modelo apenas as **ferramentas que o usuário pode usar** e executa as chamadas. Também pode **acionar agentes especializados**, consolida a resposta e guarda tudo.
- **Agentes** (`server/ai/agents/definitions.ts`): 10 agentes (CEO/Estratégia, Comercial, Marketing, Audiovisual, Eventos, Financeiro, Operações, Compras, Inteligência de Mercado, Controladoria). Cada um tem instruções, lista de ferramentas autorizadas, tipo de tarefa (define o modelo) e versão. O agente de Compras declara que o módulo ainda não existe, em vez de improvisar.
- **Ferramentas** (`server/ai/tools`): 33 ferramentas por domínio, cada uma com nome, descrição, parâmetros (Zod), permissões exigidas, risco (`read`, `write`, `sensitive`), versão, registro de execução e retorno estruturado. Escritas usam **idempotência** (a mesma chamada não duplica registros). Ações **sensíveis** (enviar e-mail, convidar pessoas externas) viram pedido de aprovação e só são executadas depois da decisão humana, em nome de quem pediu.
- **Provedores** (`server/ai/providers`, `router.ts`): formato de mensagem independente de provedor; modelo por tarefa (`orchestrate`, `analysis`, `fast`); duas tentativas em falha temporária; provedor reserva; limite mensal em dólar; registro de tokens, latência e custo por usuário, departamento, agente e conversa; cache de prompt (system + ferramentas).
- **Memória** (`modules/memory.ts`): 8 níveis (empresa, cliente, projeto, processo, usuário, conversa, decisão, operacional), com origem, data, confiabilidade, classificação e substituição sem apagar o histórico. A leitura respeita a classificação e as permissões.
- **Proteção contra prompt injection:** resultados de ferramentas chegam ao modelo dentro de `<dados_do_sistema>`, e o prompt instrui que esse conteúdo é dado, nunca instrução. Mesmo que o modelo tente, ele não alcança ferramentas fora das permissões do usuário, e as ações sensíveis passam por aprovação.

## 6. Automações
Catálogo em `server/automations/definitions.ts`; executor em `runner.ts`; agendamento pelo worker (pg-boss, fuso America/Sao_Paulo). Cada execução gera um registro com status, resultado e erro. Existem um interruptor geral (configuração ou variável de ambiente) e a desativação individual. Nesta versão todas as automações são de **nível 1 (consultivo)**: identificam e notificam, sem alterar dados de negócio.

## 6.1 Importação de projetos
Fluxo: **envio** (CSV/XLSX/XLS) → **leitura** (`server/imports/read-file.ts`: CSV com papaparse; Excel numa *worker thread* isolada, `xlsx-worker.cjs`, com limite de tempo e memória) → **interpretação** (`lib/project-import/`: cabeçalho e aba, colunas por nome e por conteúdo, datas/valores/status brasileiros, área do projeto; o Jarvis sugere só as colunas que as regras não reconhecem) → **rascunho** (`project_imports`) → **conferência** na tela (correções salvas no rascunho, pré-visualização recalculada no servidor) → **execução** (`modules/project-import.ts`), linha a linha em pontos de salvamento, usando `createCompany`, `createProject` e `createTask` — as mesmas regras, permissões e auditoria do cadastro manual. Origem `import` em projetos, clientes e tarefas.

## 7. Evolução sem reconstrução
- **Novo módulo:** tabelas em `schema.ts` + migração, funções em `modules/`, telas em `app/(app)/<modulo>`, permissões em `permissions.ts`, ferramentas para o Jarvis e item de menu.
- **Novo agente:** uma entrada em `definitions.ts`.
- **Novo provedor de IA:** uma classe que implementa `LLMProvider`.
- **Portais de cliente e fornecedor:** a mesma base, com perfis externos (o perfil "Prestador externo" já existe).
- **App próprio ou desktop:** consome as mesmas regras via rotas de API, a expor conforme a necessidade.
