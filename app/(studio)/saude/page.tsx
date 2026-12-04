import Head from "@/components/Head";
import SaudeTela from "@/components/saude/SaudeTela";
import AtalhoApple from "@/components/saude/AtalhoApple";
import { supabaseServer } from "@/lib/supabase/server";
import { linkAssinado, r2Configurado } from "@/lib/drive/r2";
import { atualizarAmbiente } from "@/lib/saude/ambiente";
import { cruzar } from "@/lib/saude/cruzamento";
import type { Ambiente, Refeicao, Remedio, Sintoma, Sono } from "@/lib/saude/comum";

const desde = (dias: number) => new Date(Date.now() - dias * 864e5).toISOString();
const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export default async function Saude() {
  const supabase = await supabaseServer();
  const { data: cfg } = await supabase.from("saude_config").select("cidade,lat,lng,remedios,fc_max,fc_repouso").maybeSingle();

  // clima e ar de hoje: busca sozinho se ainda não tem
  if (cfg?.lat != null && cfg?.lng != null) {
    const { data: hoje } = await supabase.from("saude_ambiente").select("dia").eq("dia", hojeSP()).maybeSingle();
    if (!hoje) await atualizarAmbiente(supabase, { lat: cfg.lat, lng: cfg.lng, cidade: cfg.cidade }, 7).catch((e) => console.error("ambiente:", e));
  }

  const [ref, sint, rem, amb, sono, trn] = await Promise.all([
    supabase.from("saude_refeicoes").select("id,quando,descricao,itens,categorias,arquivo_id").gte("quando", desde(120)).order("quando", { ascending: false }).limit(1000),
    supabase.from("saude_sintomas").select("id,quando,tipo,intensidade,usou_remedio,notas").gte("quando", desde(120)).order("quando", { ascending: false }).limit(1000),
    supabase.from("saude_remedios").select("id,quando,nome,dose,motivo").gte("quando", desde(30)).order("quando", { ascending: false }).limit(300),
    supabase.from("saude_ambiente").select("dia,cidade,temp_min,temp_max,umidade,pm25,pm10,ozonio").gte("dia", desde(120).slice(0, 10)).order("dia", { ascending: false }),
    supabase.from("saude_sono").select("*").gte("dia", desde(30).slice(0, 10)).order("dia", { ascending: false }),
    supabase.from("atv_atividades").select("inicio,trimp,zonas_s").gte("inicio", desde(120)).limit(2000),
  ]);
  const refeicoes = (ref.data ?? []) as Refeicao[], sintomas = (sint.data ?? []) as Sintoma[];
  const ambiente = ((amb.data ?? []) as Ambiente[]).map((a) => ({ ...a, temp_min: a.temp_min == null ? null : Number(a.temp_min), temp_max: a.temp_max == null ? null : Number(a.temp_max), umidade: a.umidade == null ? null : Number(a.umidade), pm25: a.pm25 == null ? null : Number(a.pm25), pm10: a.pm10 == null ? null : Number(a.pm10), ozonio: a.ozonio == null ? null : Number(a.ozonio) }));
  const suspeitos = cruzar(refeicoes, sintomas, ambiente, undefined, (trn.data ?? []).map((t) => ({ ...t, trimp: t.trimp == null ? null : Number(t.trimp) })));

  const { data: chave } = await supabase.from("ep_tokens").select("usado_em").eq("escopo", "saude").maybeSingle();
  const ultimaNoite = ((sono.data ?? []) as Sono[]).find((s) => s.horas != null)?.dia ?? null;

  // fotos das refeições dos últimos 7 dias
  const recentes = refeicoes.filter((r) => r.quando >= desde(7));
  const ids = recentes.map((r) => r.arquivo_id).filter((x): x is string => !!x);
  const fotos: Record<string, string> = {};
  if (ids.length && r2Configurado()) {
    const { data: arqs } = await supabase.from("drive_arquivos").select("id,chave_mini").in("id", ids);
    await Promise.all((arqs ?? []).filter((a) => a.chave_mini).map(async (a) => { fotos[a.id] = await linkAssinado(a.chave_mini!, "GET", 3600, { tipo: "image/jpeg" }); }));
  }

  return (
    <>
      <Head titulo="Saúde" sub="O que você come, como você está e o ar que respira, cruzados para achar gatilhos da asma." />
      <SaudeTela
        config={{ cidade: cfg?.cidade ?? null, temLocal: cfg?.lat != null, remedios: (cfg?.remedios as { nome: string; dose?: string }[]) ?? [], fc_max: cfg?.fc_max ?? null, fc_repouso: cfg?.fc_repouso ?? null }}
        refeicoes={recentes} sintomas={sintomas.filter((s) => s.quando >= desde(7))} remedios={((rem.data ?? []) as Remedio[]).filter((r) => r.quando >= desde(7))}
        ambiente={ambiente.slice(0, 8)} sono={(sono.data ?? []) as Sono[]} crises={sintomas.filter((x) => x.tipo === "asma").map((x) => x.quando)} fotos={fotos} suspeitos={suspeitos} podeFoto={r2Configurado()} />
      <AtalhoApple temChave={!!chave} usadoEm={chave?.usado_em ?? null} ultimaNoite={ultimaNoite} />
    </>
  );
}
