-- Estúdio Pessoal · migração 0002
-- Módulo Vagas (vindo do repositório vagascesar), com prefixo vaga_ e RLS por dono.
-- Mesmas colunas do original; só os nomes das tabelas mudaram:
--   profiles → vaga_perfis · jobs → vaga_vagas · applications → vaga_candidaturas
--   application_events → vaga_eventos · cv_versions → vaga_cv_versoes · chat_messages → vaga_chat

create extension if not exists "pgcrypto";

create table if not exists public.vaga_perfis (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  description text,
  levels text[] default '{}',
  cv_file_name text,
  cv_text text,
  extracted_skills text[] default '{}',
  suggested_roles jsonb default '[]'::jsonb,
  search_prefs jsonb,
  last_search jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.vaga_vagas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  external_id text not null,
  title text not null,
  company text not null,
  city text,
  region text,
  mode text,
  source text,
  posted text,
  salary text,
  url text,
  match int,
  summary text,
  resp text[] default '{}',
  req text[] default '{}',
  dif text[] default '{}',
  benef text[] default '{}',
  keywords text[] default '{}',
  strengths text[] default '{}',
  gaps text[] default '{}',
  raw jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, external_id)
);

create table if not exists public.vaga_candidaturas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  job_id uuid not null unique references public.vaga_vagas (id) on delete cascade,
  stage text not null default 'salva',
  custom_stage text,
  cv_extras text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vaga_eventos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  application_id uuid not null references public.vaga_candidaturas (id) on delete cascade,
  stage text not null,
  custom_stage text,
  event_date date not null default current_date,
  note text,
  reason text,
  lessons jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.vaga_cv_versoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  application_id uuid not null references public.vaga_candidaturas (id) on delete cascade,
  content jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.vaga_chat (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  application_id uuid not null references public.vaga_candidaturas (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  options jsonb,
  chosen int,
  created_at timestamptz not null default now()
);

create index if not exists vaga_eventos_app on public.vaga_eventos (application_id, event_date);
create index if not exists vaga_chat_app on public.vaga_chat (application_id, created_at);
create index if not exists vaga_cv_app on public.vaga_cv_versoes (application_id, created_at desc);

select public.ep_owner_policy('vaga_perfis');
select public.ep_owner_policy('vaga_vagas');
select public.ep_owner_policy('vaga_candidaturas');
select public.ep_owner_policy('vaga_eventos');
select public.ep_owner_policy('vaga_cv_versoes');
select public.ep_owner_policy('vaga_chat');
