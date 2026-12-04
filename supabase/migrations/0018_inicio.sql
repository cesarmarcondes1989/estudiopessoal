-- Estúdio Pessoal · migração 0018
-- Recomendação do dia na tela inicial: guardada com o "retrato" dos dados que a gerou (hash),
-- para só chamar a IA de novo quando algo mudar (sono novo, refeição, crise, treino, tarefa…).

create table if not exists public.ini_recomendacoes (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  hash       text not null,
  conteudo   jsonb not null,          -- { manchete, dicas: [{ icone, texto }] }
  criado_em  timestamptz not null default now()
);
create index if not exists ini_recomendacoes_user on public.ini_recomendacoes (user_id, criado_em desc);
select public.ep_owner_policy('ini_recomendacoes');
