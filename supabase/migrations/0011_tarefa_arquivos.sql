-- Estúdio Pessoal · migração 0011
-- Anexos: um arquivo do Drive pode estar em várias tarefas, e uma tarefa pode ter vários arquivos.

create table if not exists public.tarefa_arquivos (
  tarefa_id  bigint not null references public.tarefas(id) on delete cascade,
  arquivo_id uuid   not null references public.drive_arquivos(id) on delete cascade,
  user_id    uuid   not null default auth.uid() references auth.users(id) on delete cascade,
  criado_em  timestamptz not null default now(),
  primary key (tarefa_id, arquivo_id)
);
create index if not exists tarefa_arquivos_arquivo on public.tarefa_arquivos (arquivo_id);
select public.ep_owner_policy('tarefa_arquivos');
