import Head from "@/components/Head";
import FilmesTela, { type Projeto } from "@/components/filmes/FilmesTela";
import { supabaseServer } from "@/lib/supabase/server";
import { r2Configurado } from "@/lib/drive/r2";

export const maxDuration = 300; // o roteirista (Claude) pode levar alguns minutos procurando fotos

export default async function Filmes() {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("filme_projetos").select("id,pedido,formato,roteiro,status,erro,arquivo_id,criado_em").order("criado_em", { ascending: false }).limit(30);
  const { count } = await supabase.from("drive_arquivos").select("id", { count: "exact", head: true }).like("mime", "image/%").eq("status", "pronto").is("lixeira_em", null);
  return (
    <>
      <Head titulo="Filmes" sub="Peça em uma frase; a IA escolhe as fotos do Drive e os pedais do Strava, escreve o roteiro e o Remotion monta o vídeo." />
      <FilmesTela projetos={(data ?? []) as Projeto[]} semTabela={!!error} fotos={count ?? 0} podeDrive={r2Configurado()} />
    </>
  );
}
