# Estratégia de testes e evidências

## Como rodar
```bash
npm test            # 38 testes unitários e de integração com PostgreSQL real (banco bluemotion_test recriado)
npm run test:e2e    # navegador (Playwright) contra o build de produção e o banco bluemotion_e2e
npm run typecheck   # TypeScript
```
Para o E2E, rode `npm run build` antes. Se o Playwright não tiver navegador próprio, use o Chrome do sistema: `PW_CHROME_PATH=/usr/bin/google-chrome npm run test:e2e`.

## Resultado em 09/12/2026
- `npm test`: **9 arquivos, 38 testes, 38 aprovados.**
- `npm run test:e2e`: **2 cenários, 2 aprovados.**
- `npm run build`: concluído, 40 rotas.
- `npm audit --omit=dev`: 0 vulnerabilidades.

## Cobertura por processo do prompt

| Processo | Testes | Resultado |
|---|---|---|
| **1 — Lead até projeto** | Integração (`processo1-lead-ate-projeto.test.ts`) **e** E2E no navegador (`processo1-lead-ate-projeto.spec.ts`): lead → bloqueio de duplicidade → contato → atividade → oportunidade → etapa → proposta com catálogo, custo e margem (45%) → aprovação → PDF (bloqueado antes, liberado depois) → envio → aceite (fecha a oportunidade, converte o cliente) → projeto com valor contratado → tarefas (atrasada e em andamento) → painel → automação → notificação → auditoria → celular | ✅ |
| **5 — Jarvis** | `processo5-jarvis.test.ts`: comando → consulta real → ferramenta autorizada → registro → resposta; bloqueio de ferramenta sem permissão; idempotência; validação de parâmetros; ação sensível só depois da aprovação e em nome de quem pediu; delegação para agente; prompt injection; interruptor; aviso claro sem provedor | ✅ com provedor roteirizado · ❌ com modelo real (sem chave) |
| Autenticação | `auth.test.ts`: sessão, mensagem genérica, bloqueio após 5 tentativas, expiração, usuário desativado, link de uso único | ✅ |
| Permissões | `rbac.test.ts` + E2E `permissoes.spec.ts`: colaborador sem CRM, custos ou administração; marketing vê a proposta sem custos; prestador externo sem clientes; exceções individuais; Jarvis limitado às ferramentas do usuário; no navegador, menu e rotas bloqueados | ✅ |
| Automações | `automations.test.ts`: tarefas atrasadas (deduplicado por dia), proposta sem retorno, oportunidade parada, resumo diário, desativação e interruptor | ✅ |
| Integrações | `microsoft-oauth.test.ts` (PKCE, troca de código, criptografia, renovação, só usuários cadastrados); `providers-integrations.test.ts` (contratos Anthropic e OpenAI, 429, AES-GCM, `Retry-After` do Graph) | ✅ lógica · ❌ serviço real (credenciais) |
| Propostas com seções | `propostas-secoes.test.ts` (agrupamento, subtotais, persistência, nova versão, PDF) + E2E (seção e unidade no editor e na ficha) | ✅ |
| Cálculos | `format.test.ts`: CNPJ, reais → centavos, normalização de nomes, totais e margem, custo de IA | ✅ |
| 2 — Evento · 3 — Audiovisual · 4 — Financeiro | Dependem dos módulos da Fase 4 | ⬜ |

## Evidências (`evidence/e2e/`)
Capturas de tela de cada etapa (01 a 10), o PDF da proposta gerado no teste e o relatório HTML do Playwright (`evidence/e2e/relatorio`, gerado a cada execução). Todos os dados das evidências são de teste e ficam no banco `_e2e`.

## Próximos testes
Testes de carga (painel e funil com milhares de registros), avaliação automática do Jarvis com modelo real (precisão, custo, latência) e testes dos processos 2, 3 e 4 junto com a Fase 4.
