# Segurança da informação e LGPD

## 1. Controles implementados (e testados)

| Área | Controle | Onde | Teste |
|---|---|---|---|
| Senhas | Argon2id (m = 19 MiB, t = 2, p = 1, recomendação OWASP); mínimo de 10 caracteres com letras e números | `server/auth/password.ts` | ✅ |
| Login | Mensagem genérica; **bloqueio por 15 min após 5 tentativas**; limite de 20 tentativas por IP a cada 15 min; tudo auditado | `server/auth/session.ts`, `web/rate-limit.ts` | ✅ |
| Sessão | Token aleatório no cookie; no banco só o **hash SHA-256**; cookie `HttpOnly`, `SameSite=Lax`, `Secure` em produção; expira por inatividade (8 h) e por tempo absoluto (7 dias); derrubada ao trocar senha, perfil ou exceção de permissão | `server/auth/session.ts` | ✅ |
| Recuperação de acesso | Link de **uso único** válido por 1 h, gerado pelo administrador; o sistema não guarda o link | `createPasswordResetToken` | ✅ (inclusive no navegador) |
| Autorização | RBAC com perfil + departamento + exceções individuais (negação prevalece); **checagem no servidor em toda função de domínio**; rotas e menu filtrados | `server/auth/*`, `modules/*` | ✅ |
| Dados estratégicos | Custos e margens só com `proposals.view_costs`; valores contratados só com `projects.view_financial`; painel financeiro só com `dashboard.view_financial`; custos e margens **nunca** saem no PDF do cliente | módulos | ✅ |
| IA | Herda **exatamente** as permissões de quem pergunta; o modelo só recebe as ferramentas permitidas; parâmetros validados; idempotência; ações sensíveis vão para aprovação; interruptor geral; limite mensal de gasto | `server/ai/*` | ✅ |
| Prompt injection | Conteúdo externo (e-mails, documentos, observações) chega ao modelo marcado como `<dados_do_sistema>` e tratado como dado; o modelo não alcança ferramentas fora das permissões; o texto do modelo é exibido sem HTML (sem injeção de script) | `jarvis.ts`, `RichText.tsx` | ✅ |
| Segredos | Somente em variáveis de ambiente; `.env` fora do Git; tokens OAuth com **AES-256-GCM** e detecção de adulteração | `server/crypto.ts` | ✅ |
| Auditoria | Quem, o quê, quando, IP, antes/depois (sem campos de senha, token, segredo ou hash); consulta em Configurações › Auditoria | `server/audit.ts` | ✅ |
| Cabeçalhos HTTP | CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS em produção | `next.config.ts` | ✅ (servidor de produção) |
| Validação | Zod em toda entrada; consultas parametrizadas (ORM), sem SQL montado com texto do usuário | módulos | ✅ |
| Exclusão | Lógica (`deleted_at`) com auditoria; cliente com projeto ativo não pode ser excluído; exclusões pedidas por IA vão para aprovação | módulos | ✅ |
| Interrupção | Interruptores do Jarvis e das automações em Configurações › Sistema; `AUTOMATIONS_PAUSED=true` no servidor | `modules/settings.ts` | ✅ |
| Dependências | `npm audit --omit=dev`: **0 vulnerabilidades** em 09/12/2026 | — | ✅ |

## 2. Classificação da informação

| Classe | Exemplos | Quem acessa |
|---|---|---|
| Pública | Portfólio, textos do site | Todos |
| Interna | Projetos, tarefas, agenda de produção | Equipe conforme o perfil |
| Confidencial | Custos, margens, condições comerciais | Comercial (custos), Financeiro, Direção |
| Estratégica | Indicadores financeiros, análises de rentabilidade | Direção, Financeiro |
| Dados pessoais | Contatos de clientes, dados de colaboradores | Conforme a finalidade, com base legal registrada |

A memória do Jarvis já guarda a classificação de cada registro, e a leitura respeita a classe e as permissões. A memória "pessoal" só é visível para quem a criou.

## 3. LGPD

| Princípio | Como o sistema atende |
|---|---|
| Finalidade e necessidade | Contato comercial guarda apenas dados de trabalho (nome, cargo, e-mail, telefone); campo **base legal** no contato |
| Transparência | Auditoria completa; o Jarvis cita a origem dos dados |
| Segurança | Seção 1 |
| Controle de acesso | RBAC; indicadores de equipe medem entregas e prazos, **não pessoas** (sem vigilância) |
| Retenção e exclusão | Exclusão lógica + auditoria. **Pendente:** política de retenção (prazos por tipo de dado) e rotina de anonimização a pedido do titular, a definir com a direção |
| Rastreabilidade | `audit_log`, `ai_tool_executions`, `automation_runs`, `ai_usage` |

## 4. Pontos de atenção (a resolver antes ou logo depois da produção)
1. **Limite de requisições em memória:** vale para uma instância. Com várias instâncias, mover para o banco ou para um serviço compartilhado.
2. **CSP com `'unsafe-inline'` para scripts:** exigência atual do Next.js sem *nonce*. Evolução prevista: CSP com *nonce* por requisição.
3. **MFA:** virá pelo login Microsoft (Entra ID com Acesso Condicional, incluído no Business Premium). Recomendação: depois de ativado, exigir login Microsoft para todos e manter a senha local só para o administrador de contingência.
4. **Backups e restauração** dependem do provedor escolhido (ver `DEPLOYMENT.md`).
5. **Arquivos da empresa em contas Gmail pessoais** (achado da auditoria): migrar para o armazenamento corporativo.
6. **Uploads:** ainda não há envio de arquivos ao sistema. Quando houver: limite de tamanho, tipos permitidos, armazenamento fora do servidor web e URLs assinadas.

## Voz (0.3.0)
- O microfone só é ativado por um toque da pessoa e se desliga sozinho após silêncio; não há escuta permanente nem palavra de ativação.
- A transcrição usa o serviço de voz do navegador: o áudio vai para o fornecedor do navegador (Google no Chrome, Microsoft no Edge, Apple no Safari), sob a política de privacidade dele. O BLUEMOTION OS recebe apenas o texto transcrito, tratado como uma mensagem digitada (mesmas permissões e registros). Informar isso aos colaboradores (LGPD — transparência).
- A resposta é lida pela voz do próprio aparelho (sem envio a terceiros). Evitar usar a voz com informações sensíveis em ambientes abertos.
- Cabeçalho `Permissions-Policy: microphone=(self)` — só o próprio sistema pode pedir o microfone.

## Importação de planilhas (0.4.0)
- **Permissão própria** `projects.import` (além de `projects.edit`). Cadastrar cliente novo exige `clients.create`; importar valores exige `projects.view_financial` (sem ela, a coluna de valor é ignorada); criar as etapas como tarefas exige `tasks.edit`.
- **Nada é gravado sem conferência**: o envio só cria um rascunho. Só quem enviou (ou um administrador) confere e importa. Não sobrescreve nada: projetos duplicados são pulados por padrão e clientes existentes nunca são alterados.
- **Arquivo**: até 10 MB e 2.000 linhas; formato conferido pela assinatura do arquivo (não só pela extensão); CSV com detecção de codificação.
- **Leitura do Excel isolada**: a biblioteca SheetJS roda numa *worker thread* (ambiente JavaScript separado do servidor), com limite de 20 s e de memória; se travar, a thread é encerrada. Isso contém os dois alertas conhecidos da versão 0.18.5 publicada no npm (poluição de protótipo — GHSA-4r6h-8v6p-xvw6 — e ReDoS — GHSA-5pgg-2g8v-p4x9), que aparecem no `npm audit`. **Recomendação**: trocar pela versão 0.20.3+ distribuída pelo próprio SheetJS (`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`), que corrige ambos — exige gerar o `package-lock.json` num ambiente com acesso a `cdn.sheetjs.com` (bloqueado no ambiente de desenvolvimento usado).
- **Jarvis**: recebe só o nome da coluna e até 4 exemplos por coluna não reconhecida, marcados como dados (não instruções); as sugestões passam pela conferência.
- **Minimização (LGPD)**: a planilha inteira fica no banco só enquanto está em conferência; ao concluir ou descartar, é apagada. Permanecem o histórico (arquivo, data, usuário, números) e os dados originais de cada linha processada, ligados ao projeto criado.
- **Auditoria**: `project_import.upload`, `project_import.execute`, `project_import.discard`, além dos registros normais de cada cliente, projeto e tarefa criados.

