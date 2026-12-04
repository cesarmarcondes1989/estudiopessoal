-- Estúdio Pessoal · migração 0009
-- Drive: pastas e arquivos. Os arquivos ficam no Cloudflare R2 (privado); aqui fica o índice,
-- com o que a IA entendeu de cada foto ou documento, para a busca.

create extension if not exists "pgcrypto";
create extension if not exists unaccent;

create table if not exists public.drive_pastas (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome      text not null,
  pai_id    uuid references public.drive_pastas(id) on delete cascade,
  ia_ativa  boolean not null default true,          -- false: nada desta pasta vai para a IA
  criado_em timestamptz not null default now()
);
create index if not exists drive_pastas_pai on public.drive_pastas (user_id, pai_id);
select public.ep_owner_policy('drive_pastas');

create table if not exists public.drive_arquivos (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pasta_id      uuid references public.drive_pastas(id) on delete set null,
  nome          text not null,
  chave         text not null unique,               -- caminho do arquivo no R2
  chave_mini    text,                               -- miniatura JPEG (fotos)
  mime          text not null default 'application/octet-stream',
  tamanho       bigint not null default 0,
  largura       int,
  altura        int,
  tirada_em     timestamptz,                        -- data da foto (EXIF)
  lat           double precision,
  lng           double precision,
  status        text not null default 'enviando' check (status in ('enviando','pronto')),
  status_ia     text not null default 'pendente' check (status_ia in ('pendente','pronto','erro','desligada')),
  descricao     text,                               -- o que a IA viu / resumo do documento
  tags          text[] not null default '{}',
  pessoas       text[] not null default '{}',       -- marcadas por você
  doc_tipo      text,                               -- contrato, nota fiscal, apólice...
  vencimento    date,
  texto         text,                               -- texto lido no documento ou na imagem
  favorito      boolean not null default false,
  lixeira_em    timestamptz,
  busca         tsvector,
  criado_em     timestamptz not null default now()
);
create index if not exists drive_arquivos_pasta on public.drive_arquivos (user_id, pasta_id, criado_em desc);
create index if not exists drive_arquivos_busca on public.drive_arquivos using gin (busca);
create index if not exists drive_arquivos_venc on public.drive_arquivos (user_id, vencimento) where vencimento is not null;
select public.ep_owner_policy('drive_arquivos');

-- Índice de busca: nome, descrição, tags, pessoas, tipo e texto, sem acento.
create or replace function public.drive_indexar() returns trigger language plpgsql set search_path = public, extensions as $$
begin
  new.busca :=
    setweight(to_tsvector('portuguese', unaccent(coalesce(new.nome, ''))), 'A') ||
    setweight(to_tsvector('portuguese', unaccent(array_to_string(new.pessoas, ' ') || ' ' || array_to_string(new.tags, ' ') || ' ' || coalesce(new.doc_tipo, ''))), 'A') ||
    setweight(to_tsvector('portuguese', unaccent(coalesce(new.descricao, ''))), 'B') ||
    setweight(to_tsvector('portuguese', unaccent(left(coalesce(new.texto, ''), 20000))), 'C');
  return new;
end $$;
drop trigger if exists drive_arquivos_indexar on public.drive_arquivos;
create trigger drive_arquivos_indexar before insert or update of nome, descricao, tags, pessoas, doc_tipo, texto
  on public.drive_arquivos for each row execute function public.drive_indexar();

-- Espaço usado (para mostrar na tela)
create or replace view public.drive_uso with (security_invoker = true) as
  select user_id, count(*) as arquivos, coalesce(sum(tamanho), 0) as bytes
  from public.drive_arquivos where lixeira_em is null group by user_id;
