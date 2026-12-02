-- Estúdio Pessoal · migração 0007
-- Cenários de rescisão calculados na hora, a partir dos saldos atuais:
-- dinheiro líquido de hoje + FGTS de quem sai + multa de 40% + (bens fixos vendidos) + verbas + seguro.
-- As colunas "liquido" e "total" ficam só como registro do que veio da planilha.

alter table public.pat_cenarios add column if not exists demitidos text not null default 'nenhum';
alter table public.pat_cenarios drop constraint if exists pat_cenarios_demitidos_check;
alter table public.pat_cenarios add constraint pat_cenarios_demitidos_check check (demitidos in ('nenhum','cesar','ana','ambos'));
alter table public.pat_cenarios add column if not exists vender_fixos boolean not null default false;

-- Cenários que vieram da planilha: deduz pelo nome (só os que ainda estão no padrão)
update public.pat_cenarios set vender_fixos = true where nome ilike '%vend%' and not vender_fixos;
update public.pat_cenarios set demitidos = 'ambos'
  where demitidos = 'nenhum' and (nome ilike '%ambos%' or nome ilike '%vend%');
update public.pat_cenarios set demitidos = 'cesar'
  where demitidos = 'nenhum' and (nome ilike '%césar%' or nome ilike '%cesar%');
update public.pat_cenarios set demitidos = 'ana'
  where demitidos = 'nenhum' and nome ~* '\mana\M';
