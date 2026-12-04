-- Estúdio Pessoal · migração 0015
-- Filmes: vídeos montados com o Remotion a partir das suas fotos (e números dos módulos).
-- O roteiro é escrito pelo Claude; o MP4 é gerado no navegador e guardado no Drive.

create table if not exists public.filme_projetos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pedido      text not null,
  formato     text not null default 'vertical' check (formato in ('vertical','horizontal')),
  roteiro     jsonb,                                  -- título, cor e cenas (fotos, títulos, números)
  status      text not null default 'roteirizando' check (status in ('roteirizando','pronto','erro')),
  erro        text,
  arquivo_id  uuid references public.drive_arquivos(id) on delete set null,   -- o MP4, quando gerado
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists filme_projetos_user on public.filme_projetos (user_id, criado_em desc);
select public.ep_owner_policy('filme_projetos');
