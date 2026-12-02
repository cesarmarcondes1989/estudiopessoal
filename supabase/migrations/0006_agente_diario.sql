-- Estúdio Pessoal · migração 0006
-- Rotina diária do agente: cada proposta guarda a tarefa a que se refere, para o agente
-- não insistir na mesma tarefa todo dia (espera 7 dias depois de uma proposta).

alter table public.ag_propostas add column if not exists tarefa_id bigint references public.tarefas(id) on delete cascade;
create index if not exists ag_propostas_tarefa on public.ag_propostas (tarefa_id, criado_em desc);

-- Propostas feitas pela rotina automática
alter table public.ag_propostas drop constraint if exists ag_propostas_origem_check;
alter table public.ag_propostas add constraint ag_propostas_origem_check check (origem in ('chat','briefing','rotina'));
