-- Estúdio Pessoal · migração 0008
-- Contas em dólar: o saldo é digitado em US$ e convertido para reais com o dólar do dia.
-- pat_saldos.valor continua sempre em reais (é o que entra nos totais e no histórico);
-- valor_moeda guarda o número original em US$ e cotacao, o dólar usado na conversão.

alter table public.pat_contas add column if not exists moeda text not null default 'BRL';
alter table public.pat_contas drop constraint if exists pat_contas_moeda_check;
alter table public.pat_contas add constraint pat_contas_moeda_check check (moeda in ('BRL','USD'));

alter table public.pat_saldos add column if not exists valor_moeda numeric;
alter table public.pat_saldos add column if not exists cotacao numeric;
