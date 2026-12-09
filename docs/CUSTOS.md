# Relatório de custos

**Referência do prompt:** até **R$ 1.000/mês** de custo adicional. Nenhum serviço pago foi contratado: tudo abaixo depende da sua autorização.

Os preços em dólar vêm das páginas oficiais, consultadas em 09/12/2026. Para converter em reais, usei uma **faixa de R$ 5,00 a R$ 5,50 por dólar**, coerente com as cotações publicadas no 2º semestre de 2026. A fatura real usa a cotação do dia e pode incluir IOF e impostos do cartão internacional.

## 1. Inteligência artificial (o maior item variável)

**Preços oficiais (por milhão de tokens):**

| Modelo | Entrada | Escrita no cache (5 min) | Leitura do cache | Saída |
|---|---|---|---|---|
| Claude Sonnet 5.5 (Jarvis) | US$ 2,00 | US$ 2,50 | US$ 0,10 | US$ 10,00 |
| Claude Opus 5.5 (análises) | US$ 4,00 | US$ 5,00 | US$ 0,20 | US$ 20,00 |
| Claude Haiku 5.5 (rápidas, até 100 mil tokens) | US$ 0,10 | US$ 0,125 | US$ 0,01 | US$ 0,50 |

**Medido no código:** as definições das 33 ferramentas ocupam cerca de 6,6 mil tokens e o prompt do Jarvis cerca de 0,8 mil, totalizando um prefixo de ~8 mil tokens que o sistema **mantém em cache**.

**Estimativa por pedido ao Jarvis** (2 a 3 chamadas ao modelo, com ~3 mil tokens variáveis e ~400 de resposta por chamada): **US$ 0,03 a 0,05**. Uma **análise profunda** com agente de estratégia (Opus) fica em ~US$ 0,25.

| Cenário | Uso | IA/mês (estimado) |
|---|---|---|
| A — implantação | 3 pessoas × 10 pedidos/dia × 22 dias + 20 análises | ~US$ 40 (R$ 200–220) |
| B — uso intenso | 8 pessoas × 20 pedidos/dia × 22 dias + 60 análises | ~US$ 190 (R$ 950–1.050) |

**Controle:** o sistema bloqueia novas chamadas ao atingir `AI_MONTHLY_BUDGET_USD`. Recomendo começar com **US$ 100**. O custo real aparece em **Configurações › Custos de IA**, por pessoa, agente e modelo, e serve para recalibrar o limite depois do primeiro mês.

## 2. Hospedagem e banco

| Opção | Preço oficial | Estimativa para o BLUEMOTION OS | Prós / contras |
|---|---|---|---|
| **Railway** (recomendada para começar) | Hobby US$ 5/mês com US$ 5 de uso incluído; Pro US$ 20/mês com US$ 20 incluídos; RAM US$ 10/GB·mês, CPU US$ 20/vCPU·mês, saída US$ 0,05/GB, cobrança por segundo de uso | Web + worker + PostgreSQL usam ~0,75 GB de RAM e pouca CPU: **~US$ 10–15/mês por ambiente** (produção + homologação ≈ US$ 20–30), mais o volume do banco | Deploy simples, você já conhece. Contra: backups e alta disponibilidade exigem configuração; conferir a região mais próxima |
| **DigitalOcean** | Droplets a partir de US$ 4/mês; PostgreSQL gerenciado a partir de US$ 15/mês (alta disponibilidade a partir de US$ 30 + US$ 30); backup do Droplet a 20% (semanal) ou 30% (diário) do preço | Droplet com ≥ 2 GB (conferir preço do plano) + PostgreSQL gerenciado: **~US$ 30–40/mês** | Banco gerenciado com backup diário. Contra: um servidor para administrar |
| **Azure** (próximo do Microsoft 365) | A orçar | — | Integração natural com o Entra ID. Contra: preços e configuração mais complexos; orçar se houver interesse |

Hetzner foi descartada nesta fase: em 2026 houve dois aumentos de preço e restrição de novos servidores, e os data centers mais baratos ficam na Europa.

## 3. Outros itens

| Item | Custo |
|---|---|
| Microsoft 365 / Entra ID / Graph | Já incluído no Business Premium |
| Domínio | Subdomínio de um domínio existente: sem custo. Domínio novo: taxa anual do registro |
| HTTPS | Incluído nas plataformas acima |
| Voz (Fase 6) | A orçar quando a tecnologia for escolhida (transcrição, voz sintetizada, tempo real) |
| WhatsApp oficial (Fase 3) | Cobrança por mensagem conforme a tabela da Meta para o Brasil, a conferir na contratação |
| Canva / Adobe | Licenças existentes; a API do Canva pode exigir plano específico (a verificar) |
| Desenvolvimento | Realizado nesta plataforma; sem custo de terceiros até aqui |

## 4. Proposta para aprovação

| | Mensal |
|---|---|
| Railway — produção + homologação | ~US$ 25 |
| IA — limite inicial | até US$ 100 |
| **Total máximo** | **~US$ 125 ≈ R$ 625–690** |

O limite de IA garante que o gasto não ultrapasse o teto, mesmo se o uso crescer além do previsto. Com o uso intenso (cenário B), basta subir o limite para até ~US$ 150 e o total continua perto de R$ 1.000.
