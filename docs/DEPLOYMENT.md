# Implantação e operação

## 1. Ambientes

| Ambiente | Para quê | Banco | `APP_ENV` |
|---|---|---|---|
| Desenvolvimento | Programar e testar localmente | `bluemotion_dev` | `development` |
| Testes automatizados | `npm test` e `npm run test:e2e` (recriados a cada execução) | `bluemotion_test`, `bluemotion_e2e` | `test` |
| **Homologação** | Validar cada versão com dados de teste e integrações reais antes da produção | próprio | `staging` |
| **Produção** | Uso da equipe | próprio, com backup | `production` |

**Regra:** nada vai direto para produção. Fluxo: commit → testes → homologação → validação → produção, com a versão registrada no `CHANGELOG.md`.

## 2. Unidades a implantar

| Serviço | Comando | Observação |
|---|---|---|
| **web** | Docker alvo `web` (`node server.js`) **ou** `npm run build` + `npm start` | Porta 3000; saúde em `/api/health` |
| **worker** | Docker alvo `tools` (padrão) **ou** `npm run worker` | Uma única instância (agendamentos) |
| **migração** | `npm run setup` (antes de cada versão) | Idempotente; faça backup antes |
| **PostgreSQL 16** | gerenciado pelo provedor | Backup diário |

`docker compose up -d --build` sobe banco, migração, web e worker para homologação ou servidor próprio (ver `docker-compose.yml`).

## 3. Variáveis de ambiente (produção)
Partir do `.env.example`. Obrigatórias: `APP_ENV=production`, `APP_URL=https://<domínio>`, `DATABASE_URL`, `ENCRYPTION_KEY` (32 bytes em base64, **gerar uma nova para produção e guardar no cofre de senhas**), `BOOTSTRAP_ADMIN_EMAIL` e `BOOTSTRAP_ADMIN_NAME` (só para o 1º acesso). Para o Jarvis: `ANTHROPIC_API_KEY` e `AI_MONTHLY_BUDGET_USD`. Para o Microsoft 365: `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_REDIRECT_URI`.

> Trocar a `ENCRYPTION_KEY` invalida os tokens Microsoft guardados: cada pessoa precisaria conectar a conta de novo.

## 4. Passo a passo — Railway (opção recomendada para começar)
1. Crie o projeto e adicione um **PostgreSQL**.
2. Crie o serviço **web** a partir do repositório (Dockerfile, alvo `web`), com as variáveis da seção 3 e `DATABASE_URL` apontando para o banco do projeto.
3. Defina `npm run setup` como comando de pré-deploy (ou rode-o uma vez no serviço `tools`).
4. Crie o serviço **worker** a partir do mesmo repositório (alvo `tools`), com as mesmas variáveis.
5. Configure o **domínio** e confirme o HTTPS. Atualize `APP_URL` e `MS_REDIRECT_URI`.
6. No primeiro deploy, o bootstrap cria o administrador e mostra a senha inicial **uma única vez** no log (ou use `BOOTSTRAP_ADMIN_PASSWORD`). Troque a senha no primeiro acesso.
7. Repita para **homologação** (outro ambiente do projeto, com outro banco).

## 5. Checklist de homologação (itens não validáveis no ambiente de desenvolvimento)
- [ ] `docker build --target web` e `--target tools` concluem (o Docker Hub estava bloqueado no ambiente de desenvolvimento).
- [ ] `/api/health` responde `{"status":"ok","db":"ok"}`.
- [ ] Login, criação de usuário com link de senha e bloqueio após 5 tentativas.
- [ ] `npm run test:e2e` contra a homologação (ou rodar a suíte em CI).
- [ ] **Microsoft:** conectar uma conta, consultar a agenda pelo Jarvis, criar um rascunho de e-mail, pedir um envio (deve ir para aprovação), aprovar e conferir o e-mail enviado.
- [ ] **Jarvis com chave real:** os 12 comandos do prompt, conferindo a origem dos dados citada e o custo em Configurações › Custos de IA.
- [ ] Automações agendadas rodando no worker (ver Automações › Histórico no dia seguinte).
- [ ] Backup e **restauração** testados.

## 6. Backups e recuperação de desastres

| Item | Política |
|---|---|
| Banco | Backup diário do provedor + `pg_dump` diário para um armazenamento separado (30 dias) |
| Antes de migração ou importação | `pg_dump` manual obrigatório |
| Restauração | Teste mensal em homologação; tempo-alvo de recuperação: 4 h |
| Segredos | Cópia das variáveis de produção no cofre de senhas da empresa |
| Código | GitHub (privado), com tags por versão |

## 7. Monitoramento e alertas
- **Disponibilidade:** monitor externo em `/api/health` a cada 1–5 min, com alerta por e-mail ou Teams.
- **Logs:** JSON (pino) no coletor do provedor; nível `info` em produção.
- **Erros de IA:** registrados em `ai_usage` (falhas, latência) e visíveis em Custos de IA.
- **Automações:** status e erros em Automações › Histórico.

## 8. Rotina de manutenção

| Frequência | Tarefa |
|---|---|
| Semanal | Ver Custos de IA, falhas de automação e aprovações paradas |
| Mensal | Atualizar dependências (`npm outdated`, `npm audit`), testar restauração do backup, revisar usuários ativos e permissões |
| Trimestral | Revisar o limite de IA e os preços dos provedores; revisar a política de retenção (LGPD) |
| Antes do vencimento | Renovar o segredo do aplicativo no Entra ID |
