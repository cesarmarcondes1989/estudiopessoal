-- Estúdio Pessoal · migração 0016
-- Lugar das fotos: o GPS da foto vira um nome ("Vila Madalena, São Paulo, Brasil"), que entra na busca.

alter table public.drive_arquivos add column if not exists lugar text;   -- '' = procurado e não achado
create index if not exists drive_arquivos_geo on public.drive_arquivos (user_id) where lat is not null and lixeira_em is null;

create or replace function public.drive_indexar() returns trigger language plpgsql set search_path = public, extensions as $$
begin
  new.busca :=
    setweight(to_tsvector('portuguese', unaccent(coalesce(new.nome, ''))), 'A') ||
    setweight(to_tsvector('portuguese', unaccent(array_to_string(new.pessoas, ' ') || ' ' || array_to_string(new.tags, ' ') || ' ' || coalesce(new.doc_tipo, '') || ' ' || coalesce(new.lugar, ''))), 'A') ||
    setweight(to_tsvector('portuguese', unaccent(coalesce(new.descricao, ''))), 'B') ||
    setweight(to_tsvector('portuguese', unaccent(left(coalesce(new.texto, ''), 20000))), 'C');
  return new;
end $$;

drop trigger if exists drive_arquivos_indexar on public.drive_arquivos;
create trigger drive_arquivos_indexar before insert or update of nome, descricao, tags, pessoas, doc_tipo, texto, lugar
  on public.drive_arquivos for each row execute function public.drive_indexar();
