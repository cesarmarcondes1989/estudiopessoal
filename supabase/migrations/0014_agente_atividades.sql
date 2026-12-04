-- Estúdio Pessoal · migração 0014
-- O agente lê tudo, inclusive Atividades. Este interruptor permite desligar só a parte do Strava,
-- se um dia o Strava reclamar do uso dos dados com IA.
alter table public.atv_conexao add column if not exists compartilhar_agente boolean not null default true;
