-- Estúdio Pessoal · migração 0003
-- Módulo Mentimeter (vindo do repositório mentimeter), com prefixo ment_.
-- Nomes: polls → ment_enquetes · sessions → ment_sessoes · participants → ment_participantes
--        votes → ment_votos · session_events → ment_eventos
--
-- Acesso:
-- - Enquetes e sessões: só o dono (o apresentador logado no Studio).
-- - Participantes e votos: o dono da sessão lê (painel e histórico). Quem grava é a API
--   do Studio com a service role, porque o público vota sem login.
-- - Eventos: leitura pública. É por eles que o celular do público recebe o ao vivo
--   (Supabase Realtime). Só a API grava.

create extension if not exists "pgcrypto";

create table if not exists public.ment_enquetes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title      text not null,
  questions  jsonb not null default '[]',
  last_code  text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select public.ep_owner_policy('ment_enquetes');

create or replace function public.ment_touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists ment_enquetes_updated_at on public.ment_enquetes;
create trigger ment_enquetes_updated_at before update on public.ment_enquetes
  for each row execute function public.ment_touch_updated_at();

create table if not exists public.ment_sessoes (
  id               uuid primary key default gen_random_uuid(),
  poll_id          uuid references public.ment_enquetes(id) on delete set null,
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code             text not null,
  title            text not null,
  questions        jsonb not null default '[]',
  status           text not null default 'lobby',   -- lobby | active | results | finished
  current_question int not null default -1,
  started_at       timestamptz default now(),
  ended_at         timestamptz,
  created_at       timestamptz not null default now()
);
create index if not exists ment_sessoes_code_status on public.ment_sessoes (code, status);
create index if not exists ment_sessoes_user on public.ment_sessoes (user_id);
select public.ep_owner_policy('ment_sessoes');

create table if not exists public.ment_participantes (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.ment_sessoes(id) on delete cascade,
  name       text not null,
  score      int not null default 0,
  answers    jsonb not null default '[]',
  joined_at  timestamptz default now()
);
create index if not exists ment_participantes_sessao on public.ment_participantes (session_id);

create table if not exists public.ment_votos (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.ment_sessoes(id) on delete cascade,
  participant_id uuid not null references public.ment_participantes(id) on delete cascade,
  question_id    text not null,
  option_id      text,
  text_answer    text,
  time_taken_ms  int not null default 0,
  points         int not null default 0,
  is_correct     boolean not null default false,
  created_at     timestamptz default now(),
  unique (session_id, participant_id, question_id)
);
create index if not exists ment_votos_sessao_pergunta on public.ment_votos (session_id, question_id);

create table if not exists public.ment_eventos (
  id         bigint generated always as identity primary key,
  session_id uuid not null references public.ment_sessoes(id) on delete cascade,
  type       text not null,
  data       jsonb not null default '{}',
  created_at timestamptz default now()
);
create index if not exists ment_eventos_sessao on public.ment_eventos (session_id);

-- Participantes e votos: leitura só para o dono da sessão
alter table public.ment_participantes enable row level security;
alter table public.ment_votos enable row level security;
drop policy if exists "dono da sessao" on public.ment_participantes;
create policy "dono da sessao" on public.ment_participantes for select to authenticated
  using (exists (select 1 from public.ment_sessoes s where s.id = session_id and s.user_id = auth.uid()));
drop policy if exists "dono da sessao" on public.ment_votos;
create policy "dono da sessao" on public.ment_votos for select to authenticated
  using (exists (select 1 from public.ment_sessoes s where s.id = session_id and s.user_id = auth.uid()));

-- Eventos: leitura pública (o público acompanha ao vivo sem login)
alter table public.ment_eventos enable row level security;
drop policy if exists "leitura publica" on public.ment_eventos;
create policy "leitura publica" on public.ment_eventos for select to anon, authenticated using (true);

-- Realtime: o painel do apresentador e o celular do público escutam os eventos
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'ment_eventos') then
    alter publication supabase_realtime add table public.ment_eventos;
  end if;
end $$;
