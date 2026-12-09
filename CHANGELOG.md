# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) · versões [SemVer](https://semver.org/lang/pt-BR/).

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
