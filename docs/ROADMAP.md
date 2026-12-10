# Roadmap

Legenda: ✅ concluído e testado · 🟡 parcial / aguardando dependência externa · ⬜ a fazer

## Fase 1 — Fundação ✅
✅ Auditoria · ✅ Arquitetura · ✅ Documentação · ✅ Repositório Git · ✅ Banco (PostgreSQL + migrações) · ✅ Autenticação · ✅ Permissões (perfis, departamentos, exceções) · ✅ Interface base · 🟡 Docker (arquivos prontos, build a validar em homologação)

## Fase 2 — Operação central (MVP)
✅ Visão geral com dados reais · ✅ Clientes e contatos (ficha completa, deduplicação) · ✅ CRM (funil, oportunidades, atividades, motivo de perda, etapas personalizáveis) · ✅ Propostas (catálogo, custo, margem, aprovação, PDF, envio, aceite/recusa, nova versão) · ✅ Projetos (a partir da proposta aceita, equipe) · ✅ Tarefas (responsável, prazo, prioridade, carga por pessoa) · ✅ Aprovações · ✅ Notificações · ✅ Histórico e auditoria · 🟡 Agenda e documentos (via Microsoft 365, aguardando registro do app)

**Fase 2.1 — ajustes pela auditoria** 🟡
- ✅ Propostas com **seções** (ambientes/categorias), **unidade por item** e subtotais na tela e no PDF.
- ⬜ **Opções** lado a lado (Opção 01/02) — hoje resolvido com "Nova versão".
- ✅ **Importação inteligente de projetos** (0.4.0): CSV/Excel com estrutura própria → conferência → projetos, clientes e tarefas.
- ⬜ Importação com prévia e aprovação para os demais cadastros: prospecção B2B (leads), clientes ativos, entregas pendentes — reaproveitando o mesmo motor.

## Fase 3 — Integrações
🟡 Microsoft 365 (Entra ID, Outlook, Calendário, OneDrive/SharePoint): código pronto, aguardando credenciais · ⬜ Teams (notificações) · ⬜ Google Drive (migração) · ⬜ Canva · ⬜ Adobe (ponte local) · ⬜ Google Ads/Analytics/Perfil da Empresa · ⬜ Meta · ⬜ WhatsApp Business Platform · ⬜ Sistema financeiro atual · ⬜ Assinatura digital

## Fase 4 — Operação da Bluemotion ⬜
- **Audiovisual:** produções com pipeline Agendado → Captado → Em edição → Revisão → Entregue; calendário de gravações; checklists; arquivos por projeto; pagamento a freelancers (substitui o controle do videomaker).
- **Eventos:** cronograma, checklists (planejamento → entrega), equipe, fornecedores, custos orçado × realizado (substitui planilhas como a da APAS), relatório final.
- **Equipamentos:** cadastro e patrimônio, reservas **sem conflito** (restrição no banco), manutenção, entrada/saída/devolução, logística.
- **Mídia:** pontos (painéis de LED, indoor), inventário, inserções, disponibilidade, pacotes comerciais, ociosidade.
- **Marketing:** campanhas, calendário editorial, fluxo de conteúdo (briefing → publicação → resultado).
- **Compras e fornecedores:** solicitações, cotações e comparativos, pedidos com aprovação, avaliações.
- **Financeiro e controladoria:** integrado ao sistema atual ou absorvendo a plataforma de fornecedores; custo e margem realizados por projeto, cliente e serviço.

## Fase 5 — Inteligência
✅ Jarvis (orquestrador, conversas, ferramentas, aprovação de ações sensíveis) · ✅ 10 agentes definidos · ✅ Memória em 8 níveis · ✅ Registro de execuções · 🟡 Ativação real (chave de API) · ⬜ Adaptador **MCP** expondo as ferramentas a clientes externos · ⬜ Relatórios inteligentes semanais e mensais com o Jarvis

## Fase 6 — Automação e voz
✅ Motor de automações (nível 1) + 6 automações + histórico + interruptor · ⬜ Níveis 2–4 (preparatório, execução autorizada, autonomia supervisionada) com limites por tipo de ação · ⬜ Resumo semanal e análise mensal · ✅ Voz no navegador (0.3.0: botão de microfone, transcrição pt-BR, resposta falada, interrupção, conversa contínua até o silêncio; sem escuta permanente) · ⬜ Voz em aparelho dedicado (skill da Alexa ou caixa "Hey Jarvis" — ver avaliação no histórico do projeto) · ⬜ Avaliações automáticas do Jarvis (conjunto de casos reais, precisão, custo, latência)

## Fase 7 — Segurança e homologação
🟡 Testes automatizados (unitários, integração com banco real, E2E no navegador) · ⬜ Homologação no provedor escolhido · ⬜ Migração de dados com reconciliação · ⬜ Produção · ⬜ CSP com nonce · ⬜ Política de retenção (LGPD)

## Evolução futura
Aplicativo próprio ou desktop, portal do cliente (aprovação de propostas e campanhas, acompanhamento de projetos), portal de fornecedores, credenciamento e captação de leads em eventos, previsão de demanda e precificação inteligente.
