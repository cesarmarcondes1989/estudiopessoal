-- Estúdio Pessoal · migração 0017
-- Chaves pessoais (para o Atalho do iPhone mandar dados sem login) e fases do sono vindas do Apple Saúde.

create table if not exists public.ep_tokens (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome       text not null,
  escopo     text not null default 'saude',
  hash       text not null unique,             -- sha-256 da chave; a chave em si nunca é guardada
  criado_em  timestamptz not null default now(),
  usado_em   timestamptz
);
select public.ep_owner_policy('ep_tokens');

alter table public.saude_sono
  add column if not exists deitou       timestamptz,
  add column if not exists acordou      timestamptz,
  add column if not exists leve_min     int,
  add column if not exists profundo_min int,
  add column if not exists rem_min      int,
  add column if not exists acordado_min int;
