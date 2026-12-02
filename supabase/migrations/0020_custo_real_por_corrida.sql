-- ---------------------------------------------------------------------------
-- O que cada corrida gastou de facto, por fonte
--
-- `fund_extractions.custo_usd` só existe para as chamadas que produziram uma
-- extracção: o pipeline conta o custo e **só depois** salta a gravação quando o
-- modelo não devolveu nada utilizável. O custo de uma chamada falhada fica no
-- resumo da corrida e em sítio nenhum que se consiga somar.
--
-- Isso deixou a contabilidade cega exactamente quando era precisa. Em 5 de
-- outubro de 2026 a conta da Anthropic tentou cobrar $71,84; a soma de
-- `fund_extractions` dava $41,00, e não houve como fechar a diferença de dentro
-- da base. Um gasto que não se consegue somar não é um gasto que se consegue
-- controlar.
--
-- `source_health` já é «os números desta fonte nesta corrida». O custo é um
-- deles, e o sítio certo é aqui: uma linha por fonte por corrida, incluindo o
-- que as chamadas falhadas custaram.
--
-- Sem concessões novas: a tabela já existe e o site não a lê.
-- ---------------------------------------------------------------------------

alter table source_health
  add column if not exists custo_usd numeric(10, 6) not null default 0;

comment on column source_health.custo_usd is
  'Dólares gastos em chamadas ao modelo nesta corrida, para esta fonte, '
  'incluindo as chamadas que falharam — que fund_extractions não grava.';
