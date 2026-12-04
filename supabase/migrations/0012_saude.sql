-- Estúdio Pessoal · migração 0012
-- Saúde: refeições, sintomas, remédios, ambiente (clima e ar) e sono, para cruzar o que você come
-- e o ambiente com crises de asma e alergia. Dados sensíveis: só o dono lê e grava (RLS).

create table if not exists public.saude_config (
  user_id   uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  cidade    text,
  lat       double precision,
  lng       double precision,
  remedios  jsonb not null default '[]'::jsonb,     -- [{ "nome": "Salbutamol", "dose": "2 jatos" }]
  fc_max    int,
  fc_repouso int,
  atualizado_em timestamptz not null default now()
);
select public.ep_owner_policy('saude_config');

create table if not exists public.saude_refeicoes (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  quando      timestamptz not null default now(),
  descricao   text not null,                         -- o que você escreveu ou o que a IA viu
  itens       jsonb not null default '[]'::jsonb,    -- [{ "nome": "pão francês", "categorias": ["gluten"] }]
  categorias  text[] not null default '{}',          -- união das categorias dos itens
  arquivo_id  uuid references public.drive_arquivos(id) on delete set null,  -- foto do prato no Drive
  criado_em   timestamptz not null default now()
);
create index if not exists saude_refeicoes_quando on public.saude_refeicoes (user_id, quando desc);
select public.ep_owner_policy('saude_refeicoes');

create table if not exists public.saude_sintomas (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  quando       timestamptz not null default now(),
  tipo         text not null check (tipo in ('asma','alergia','nariz','pele','estomago','outro')),
  intensidade  smallint not null default 3 check (intensidade between 1 and 5),
  usou_remedio boolean not null default false,
  notas        text,
  criado_em    timestamptz not null default now()
);
create index if not exists saude_sintomas_quando on public.saude_sintomas (user_id, quando desc);
select public.ep_owner_policy('saude_sintomas');

create table if not exists public.saude_remedios (
  id        bigint generated always as identity primary key,
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  quando    timestamptz not null default now(),
  nome      text not null,
  dose      text,
  motivo    text,
  criado_em timestamptz not null default now()
);
create index if not exists saude_remedios_quando on public.saude_remedios (user_id, quando desc);
select public.ep_owner_policy('saude_remedios');

-- Clima e qualidade do ar do dia (Open-Meteo), no lugar onde você estava
create table if not exists public.saude_ambiente (
  id        bigint generated always as identity primary key,
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dia       date not null,
  cidade    text,
  temp_min  numeric, temp_max numeric,
  umidade   numeric,                                 -- média do dia, %
  pm25      numeric, pm10 numeric, ozonio numeric,   -- µg/m³, média do dia
  unique (user_id, dia)
);
select public.ep_owner_policy('saude_ambiente');

-- Sono (e sinais da noite) vindos do Apple Saúde pelo celular
create table if not exists public.saude_sono (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dia         date not null,                         -- o dia em que você acordou
  horas       numeric,
  fc_repouso  numeric,
  spo2_media  numeric,
  resp_media  numeric,                               -- respirações por minuto
  fonte       text not null default 'apple',
  unique (user_id, dia)
);
select public.ep_owner_policy('saude_sono');
