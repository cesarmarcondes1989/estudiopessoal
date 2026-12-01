-- Estúdio Pessoal · migração 0001
-- Base do app: tarefas/captura e patrimônio.
-- Convenção: um único schema (public), tabelas com prefixo por módulo
-- (pat_ = patrimônio, ment_ = mentimeter, midia_ = geração, vaga_ = vagas...).
-- Toda tabela tem user_id e RLS "cada um só vê o que é seu".

-- ── helper: aplica RLS padrão de dono ────────────────────────────
create or replace function public.ep_owner_policy(tbl text) returns void
language plpgsql as $$
begin
  execute format('alter table public.%I enable row level security', tbl);
  execute format('drop policy if exists "dono" on public.%I', tbl);
  execute format(
    'create policy "dono" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())',
    tbl);
end $$;

-- ── Tarefas e captura ────────────────────────────────────────────
create table if not exists public.tarefas (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titulo      text not null,
  notas       text,
  modulo      text not null default 'Tarefas',   -- de onde veio / a que se refere
  prioridade  smallint not null default 0,       -- 0 normal, 1 alta
  prazo       date,
  hora        time,
  concluida   boolean not null default false,
  concluida_em timestamptz,
  criado_em   timestamptz not null default now()
);
create index if not exists tarefas_user_aberta on public.tarefas (user_id, concluida, prazo);
select public.ep_owner_policy('tarefas');

-- Tudo o que entra pela caixa "Anotar qualquer coisa"
create table if not exists public.capturas (
  id        bigint generated always as identity primary key,
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  texto     text not null,
  destino   text not null,          -- módulo escolhido (Patrimônio, Vagas, Tarefas...)
  tipo      text,
  dados     jsonb not null default '{}'::jsonb,   -- campos extraídos (valor, data, hora...)
  tarefa_id bigint references public.tarefas(id) on delete set null,
  criado_em timestamptz not null default now()
);
create index if not exists capturas_user_data on public.capturas (user_id, criado_em desc);
select public.ep_owner_policy('capturas');

-- ── Patrimônio ───────────────────────────────────────────────────
create table if not exists public.pat_config (
  user_id      uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  custo_mensal numeric not null default 18000,   -- custo de vida, base dos "meses de liberdade"
  meta_valor   numeric not null default 2500000,
  meta_ano     int not null default 2027,
  planilha_id  text,                              -- Google Sheets para importar o histórico
  atualizado_em timestamptz not null default now()
);
select public.ep_owner_policy('pat_config');

create table if not exists public.pat_contas (
  id        bigint generated always as identity primary key,
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome      text not null,
  dono      text not null default 'César' check (dono in ('César','Ana','Casal')),
  tipo      text not null check (tipo in ('liquido','fixo')),
  ordem     int not null default 0,
  ativa     boolean not null default true,
  criado_em timestamptz not null default now()
);
select public.ep_owner_policy('pat_contas');

-- Saldo de cada conta em cada mês (mes = dia 1 do mês)
create table if not exists public.pat_saldos (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  conta_id bigint not null references public.pat_contas(id) on delete cascade,
  mes      date not null,
  valor    numeric not null,
  unique (conta_id, mes)
);
select public.ep_owner_policy('pat_saldos');

-- Totais por mês: o gráfico lê daqui. O "fechar o mês" grava aqui também,
-- e a importação da planilha preenche os meses antigos (sem detalhe por conta).
create table if not exists public.pat_historico (
  id      bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mes     date not null,
  liquido numeric not null default 0,
  fixo    numeric not null default 0,
  unique (user_id, mes)
);
select public.ep_owner_policy('pat_historico');

create table if not exists public.pat_metas (
  id        bigint generated always as identity primary key,
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ano       int not null,
  meta      numeric not null,
  realizado numeric,
  unique (user_id, ano)
);
select public.ep_owner_policy('pat_metas');

-- Simulador "E se eu sair da empresa?"
create table if not exists public.pat_cenarios (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome     text not null,
  liquido  numeric not null default 0,   -- saldo líquido da rescisão
  verbas   numeric not null default 0,   -- férias, 13º, saldo de salário
  seguro   numeric not null default 0,   -- seguro-desemprego
  total    numeric not null default 0,
  ordem    int not null default 0
);
select public.ep_owner_policy('pat_cenarios');

create table if not exists public.pat_pontos (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  programa text not null,
  pontos   numeric not null default 0,
  obs      text,
  atualizado_em timestamptz not null default now(),
  unique (user_id, programa)
);
select public.ep_owner_policy('pat_pontos');
