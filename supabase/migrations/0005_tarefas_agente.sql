-- Estúdio Pessoal · migração 0005
-- 1) Tarefas com detalhamento: descrição (coluna "notas", que já existia), checklist e data de atualização.
-- 2) Agente supervisor: conversas, propostas (o agente sugere, você aprova) e briefing do dia.

-- ── Tarefas ──
alter table public.tarefas add column if not exists subtarefas jsonb not null default '[]'::jsonb;  -- [{ "texto": "...", "feita": false }]
alter table public.tarefas add column if not exists atualizado_em timestamptz not null default now();

-- ── Agente: conversas ──
create table if not exists public.ag_conversas (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titulo        text not null default 'Conversa',
  mensagens     jsonb not null default '[]'::jsonb,   -- histórico no formato da API do Claude
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists ag_conversas_user on public.ag_conversas (user_id, atualizado_em desc);
select public.ep_owner_policy('ag_conversas');

-- ── Agente: propostas. Nada é alterado sem o seu "Aplicar". ──
create table if not exists public.ag_propostas (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  conversa_id uuid references public.ag_conversas(id) on delete set null,
  origem      text not null default 'chat' check (origem in ('chat','briefing')),
  acao        text not null check (acao in ('criar_tarefa','atualizar_tarefa','concluir_tarefa')),
  resumo      text not null,
  motivo      text,
  dados       jsonb not null default '{}'::jsonb,
  status      text not null default 'pendente' check (status in ('pendente','aplicada','recusada')),
  criado_em   timestamptz not null default now(),
  decidido_em timestamptz
);
create index if not exists ag_propostas_user_status on public.ag_propostas (user_id, status, criado_em desc);
select public.ep_owner_policy('ag_propostas');

-- ── Agente: briefing do dia (um por dia) ──
create table if not exists public.ag_briefings (
  id        bigint generated always as identity primary key,
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  dia       date not null,
  texto     text not null,
  criado_em timestamptz not null default now(),
  unique (user_id, dia)
);
select public.ep_owner_policy('ag_briefings');
