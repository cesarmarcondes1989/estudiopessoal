-- Estúdio Pessoal · migração 0013
-- Atividades: pedais e treinos importados do Strava, com zonas de FC, carga (TRIMP) e forma.

-- Chaves do Strava: só o servidor lê (RLS ligado e nenhuma regra = ninguém pela tela).
create table if not exists public.atv_strava_tokens (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  athlete_id    bigint not null,
  access_token  text not null,
  refresh_token text not null,
  expires_at    bigint not null,
  atualizado_em timestamptz not null default now()
);
alter table public.atv_strava_tokens enable row level security;

-- O que a tela pode ver da conexão
create table if not exists public.atv_conexao (
  user_id      uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  athlete_id   bigint,
  nome         text,
  foto         text,
  conectado_em timestamptz not null default now(),
  ultima_sync  timestamptz,
  importou_tudo boolean not null default false,
  erro         text
);
select public.ep_owner_policy('atv_conexao');

create table if not exists public.atv_atividades (
  id             bigint primary key,                 -- id da atividade no Strava
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fonte          text not null default 'strava',
  nome           text not null,
  tipo           text not null,                      -- Ride, VirtualRide, Run, Walk…
  inicio         timestamptz not null,
  distancia_m    numeric not null default 0,
  tempo_mov_s    int not null default 0,
  tempo_total_s  int not null default 0,
  elevacao_m     numeric not null default 0,
  vel_media      numeric,                            -- m/s
  vel_max        numeric,
  fc_media       numeric,
  fc_max         numeric,
  potencia_media numeric,
  potencia_norm  numeric,                            -- weighted average watts
  kj             numeric,
  trimp          numeric,                            -- carga do treino pela FC
  zonas_s        int[],                              -- segundos em Z1..Z5 (null = ainda não calculado)
  polyline       text,
  importado_em   timestamptz not null default now()
);
create index if not exists atv_atividades_inicio on public.atv_atividades (user_id, inicio desc);
select public.ep_owner_policy('atv_atividades');
