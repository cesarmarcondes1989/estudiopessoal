-- Estúdio Pessoal · migração 0010
-- O espaço usado conta só arquivos que chegaram inteiros; limpa reservas de envios que falharam.

create or replace view public.drive_uso with (security_invoker = true) as
  select user_id, count(*) as arquivos, coalesce(sum(tamanho), 0) as bytes
  from public.drive_arquivos where lixeira_em is null and status = 'pronto' group by user_id;

delete from public.drive_arquivos where status = 'enviando' and criado_em < now() - interval '1 hour';
