-- Estúdio Pessoal · migração 0004
-- Criação com IA: Vídeos e 3D (vindos do repositório estudio-ia) e Imagens.
-- Nomes: series → midia_series · runs → midia_videos · shots → midia_cenas · events → midia_eventos
--        models3d → midia_modelos3d · settings → midia_config · (novo) midia_imagens
--
-- Acesso: quem grava é o servidor (service role), porque o pipeline de vídeo roda em segundo
-- plano no Workflow da Vercel, sem sessão de usuário. A tela lê com o login do Studio e só
-- enxerga o que é seu (RLS); cenas e eventos herdam o dono do vídeo.

create extension if not exists "pgcrypto";

create table if not exists public.midia_series (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  bible jsonb not null default '{}'::jsonb,
  reference_image_url text,
  story_so_far text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.midia_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  series_id uuid references public.midia_series(id) on delete set null,
  episode_number int not null default 1,
  status text not null default 'queued',      -- queued | running | done | failed | cancelled | cancel_requested
  stage text not null default 'fila',
  config jsonb not null,
  theme text,
  script jsonb,
  reference_image_url text,
  music_url text,
  narration_url text,
  merged_video_url text,
  final_video_url text,
  thumbnail_url text,
  final_score numeric,
  story_score numeric,
  story_notes text,
  review jsonb,
  summary text,
  cost_usd numeric not null default 0,
  error text,
  workflow_run_id text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists public.midia_cenas (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.midia_videos(id) on delete cascade,
  idx int not null,
  duration int not null,
  description text,
  prompt text,
  keyframe_url text,
  keyframe_prompt text,
  keyframe_ok boolean,
  keyframe_notes text,
  status text not null default 'pending',
  attempts int not null default 0,
  video_url text,
  last_frame_url text,
  score numeric,
  verdict jsonb,
  cost_usd numeric not null default 0,
  updated_at timestamptz not null default now(),
  unique (run_id, idx)
);

create table if not exists public.midia_eventos (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.midia_videos(id) on delete cascade,
  level text not null default 'info',
  stage text,
  message text not null,
  data jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.midia_modelos3d (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  provider text not null,                  -- fal | runpod
  status text not null default 'queued',   -- queued | running | done | failed
  prompt text,
  image_url text,
  glb_url text,
  options jsonb not null default '{}'::jsonb,
  job_id text,
  queue_ms int,
  exec_ms int,
  details jsonb,
  cost_usd numeric not null default 0,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

-- Configurações do servidor (ex.: workflow da GPU no RunPod). Sem acesso pela tela.
create table if not exists public.midia_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- Imagens geradas (módulo Imagens)
create table if not exists public.midia_imagens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  prompt text not null,
  modelo text not null,
  formato text not null default '1:1',
  referencias text[] not null default '{}',
  status text not null default 'running',   -- running | done | failed
  urls text[] not null default '{}',
  cost_usd numeric not null default 0,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists midia_eventos_run on public.midia_eventos (run_id, id);
create index if not exists midia_cenas_run on public.midia_cenas (run_id, idx);
create index if not exists midia_videos_user on public.midia_videos (user_id, created_at desc);
create index if not exists midia_videos_serie on public.midia_videos (series_id, episode_number);
create index if not exists midia_modelos3d_user on public.midia_modelos3d (user_id, created_at desc);
create index if not exists midia_imagens_user on public.midia_imagens (user_id, created_at desc);

-- RLS: leitura só do dono. Ninguém grava pela tela (o servidor usa a service role).
alter table public.midia_series enable row level security;
alter table public.midia_videos enable row level security;
alter table public.midia_cenas enable row level security;
alter table public.midia_eventos enable row level security;
alter table public.midia_modelos3d enable row level security;
alter table public.midia_config enable row level security;
alter table public.midia_imagens enable row level security;

drop policy if exists "dono le" on public.midia_series;
create policy "dono le" on public.midia_series for select to authenticated using (user_id = auth.uid());
drop policy if exists "dono le" on public.midia_videos;
create policy "dono le" on public.midia_videos for select to authenticated using (user_id = auth.uid());
drop policy if exists "dono le" on public.midia_modelos3d;
create policy "dono le" on public.midia_modelos3d for select to authenticated using (user_id = auth.uid());
drop policy if exists "dono le" on public.midia_imagens;
create policy "dono le" on public.midia_imagens for select to authenticated using (user_id = auth.uid());
drop policy if exists "dono do video le" on public.midia_cenas;
create policy "dono do video le" on public.midia_cenas for select to authenticated
  using (exists (select 1 from public.midia_videos v where v.id = run_id and v.user_id = auth.uid()));
drop policy if exists "dono do video le" on public.midia_eventos;
create policy "dono do video le" on public.midia_eventos for select to authenticated
  using (exists (select 1 from public.midia_videos v where v.id = run_id and v.user_id = auth.uid()));

-- Tempo real: a tela do vídeo acompanha cada etapa ao vivo
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['midia_videos','midia_cenas','midia_eventos'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- Pasta pública de arquivos (imagens de entrada, .glb, imagens geradas).
-- Os nomes dos arquivos são aleatórios (uuid); quem tem o link consegue abrir.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('midia', 'midia', true, 104857600)
    on conflict (id) do update set public = true;
  end if;
end $$;
