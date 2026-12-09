# BLUEMOTION OS

Sistema operacional empresarial da **Bluemotion** (marketing, audiovisual, eventos, mídia e tecnologia), com a inteligência central **Jarvis**.

Clientes, funil comercial, propostas com margem e aprovação, projetos, tarefas, aprovações, automações e o Jarvis, num único ambiente, com permissões por perfil e auditoria de tudo.

> Situação detalhada: [`STATUS_GERAL_BLUEMOTION_OS.md`](STATUS_GERAL_BLUEMOTION_OS.md) · Auditoria: [`AUDITORIA_GERAL_BLUEMOTION.md`](AUDITORIA_GERAL_BLUEMOTION.md)

## Requisitos
- Node.js 22 ou superior
- PostgreSQL 16 ou superior

## Rodar localmente
```bash
cp .env.example .env          # preencha DATABASE_URL e BOOTSTRAP_ADMIN_EMAIL / _NAME (e ENCRYPTION_KEY)
npm ci
npm run setup                 # migrações + dados de referência + 1º administrador (senha mostrada uma vez)
npm run dev                   # http://localhost:3000
npm run worker                # em outro terminal: automações agendadas
```
Gerar a `ENCRYPTION_KEY`: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`

O Jarvis fica desativado, com um aviso claro na tela, até que `ANTHROPIC_API_KEY` (ou `OPENAI_API_KEY`) seja definida. O login e a integração Microsoft 365 ativam quando as variáveis `MS_*` forem preenchidas (passo a passo em [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md)).

## Com Docker
```bash
cp .env.example .env   # inclua POSTGRES_PASSWORD
docker compose up -d --build
```

## Testes
```bash
npm test             # unitários + integração (banco real)
npm run build && npm run test:e2e   # navegador, fluxo completo lead → projeto
npm run typecheck
```

## Documentação
| Documento | Conteúdo |
|---|---|
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Arquitetura, decisões e alternativas |
| [`docs/DATABASE.md`](docs/DATABASE.md) | Entidades, convenções, migrações, backups |
| [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md) | Microsoft 365 (passo a passo), IA e próximas integrações |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Controles de segurança, classificação e LGPD |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Ambientes, implantação, backups, monitoramento, manutenção |
| [`docs/CUSTOS.md`](docs/CUSTOS.md) | Relatório de custos (IA, hospedagem) |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Fases e situação |
| [`docs/TESTES.md`](docs/TESTES.md) | Estratégia de testes e evidências |
| [`docs/MANUAL_DO_USUARIO.md`](docs/MANUAL_DO_USUARIO.md) | Manual para a equipe |
| [`CHANGELOG.md`](CHANGELOG.md) | Histórico de versões |
