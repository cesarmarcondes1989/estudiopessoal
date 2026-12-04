import Head from "@/components/Head";
import AtividadesTela from "@/components/atividades/AtividadesTela";
import { supabaseServer } from "@/lib/supabase/server";
import { stravaConfigurado } from "@/lib/atividades/strava";
import { FC_MAX_PADRAO, forma, planoSemana, zonas } from "@/lib/atividades/calc";
import { hojeSP } from "@/lib/tarefas";

export const maxDuration = 120; // a sincronização com o Strava roda nas ações desta página

const PEDAL = ["Ride", "VirtualRide", "GravelRide", "MountainBikeRide", "EBikeRide", "EMountainBikeRide", "Velomobile"];
const agora = () => Date.now();
const inicioSemana = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };

export default async function Atividades({ searchParams }: { searchParams: Promise<{ strava?: string }> }) {
  const { strava } = await searchParams;
  const supabase = await supabaseServer();
  const d180 = new Date(agora() - 200 * 864e5).toISOString();
  const [{ data: con }, { data: cfg }, { data: atvs }, { data: tot }, { data: crises }, { data: amb }] = await Promise.all([
    supabase.from("atv_conexao").select("nome,foto,ultima_sync,importou_tudo,erro,compartilhar_agente").maybeSingle(),
    supabase.from("saude_config").select("fc_max,fc_repouso").maybeSingle(),
    supabase.from("atv_atividades").select("id,nome,tipo,inicio,distancia_m,tempo_mov_s,elevacao_m,vel_media,fc_media,fc_max,potencia_norm,trimp,zonas_s").gte("inicio", d180).order("inicio", { ascending: false }).limit(2000),
    supabase.from("atv_atividades").select("tipo,inicio,distancia_m,tempo_mov_s,elevacao_m,vel_media").order("distancia_m", { ascending: false }).limit(5000),
    supabase.from("saude_sintomas").select("quando").eq("tipo", "asma").gte("quando", new Date(agora() - 3 * 864e5).toISOString()).limit(1),
    supabase.from("saude_ambiente").select("temp_min").eq("dia", hojeSP()).maybeSingle(),
  ]);
  const lista = (atvs ?? []).map((a) => ({ ...a, distancia_m: Number(a.distancia_m), elevacao_m: Number(a.elevacao_m), trimp: a.trimp == null ? null : Number(a.trimp), fc_media: a.fc_media == null ? null : Number(a.fc_media) }));
  const fcMax = cfg?.fc_max ?? FC_MAX_PADRAO;

  // semanas (segunda a domingo), últimas 12
  const hoje = new Date(agora()), s0 = inicioSemana(hoje);
  const semanas = Array.from({ length: 12 }, (_, i) => {
    const ini = new Date(s0); ini.setDate(ini.getDate() - 7 * (11 - i));
    const fim = new Date(ini); fim.setDate(fim.getDate() + 7);
    const da = lista.filter((a) => new Date(a.inicio) >= ini && new Date(a.inicio) < fim);
    return { inicio: ini.toISOString().slice(0, 10), km: da.reduce((s, a) => s + a.distancia_m, 0) / 1000, horas: da.reduce((s, a) => s + a.tempo_mov_s, 0) / 3600, elevacao: da.reduce((s, a) => s + a.elevacao_m, 0), treinos: da.length };
  });
  const horas4 = semanas.slice(-5, -1).reduce((s, w) => s + w.horas, 0) / 4;
  const f = forma(lista);
  const z28 = [0, 0, 0, 0, 0];
  lista.filter((a) => new Date(a.inicio).getTime() > agora() - 28 * 864e5 && a.zonas_s).forEach((a) => a.zonas_s!.forEach((s: number, i: number) => (z28[i] += s)));

  const pedais = (tot ?? []).filter((a) => PEDAL.includes(a.tipo)).map((a) => ({ ...a, distancia_m: Number(a.distancia_m), elevacao_m: Number(a.elevacao_m), vel_media: a.vel_media == null ? null : Number(a.vel_media) }));
  const ano = String(hoje.getFullYear());
  const noAno = pedais.filter((a) => a.inicio.startsWith(ano));
  const recordes = {
    distancia: pedais[0] ?? null,
    subida: [...pedais].sort((a, b) => b.elevacao_m - a.elevacao_m)[0] ?? null,
    tempo: [...pedais].sort((a, b) => b.tempo_mov_s - a.tempo_mov_s)[0] ?? null,
    kmAno: noAno.reduce((s, a) => s + a.distancia_m, 0) / 1000, pedaisAno: noAno.length, total: (tot ?? []).length,
  };

  return (
    <>
      <Head titulo="Atividades" sub="Seus pedais e treinos do Strava, com zonas de FC, carga, forma e o plano da semana." />
      <AtividadesTela
        configurado={stravaConfigurado()} conexao={con ?? null} aviso={strava ?? null}
        fcMax={fcMax} fcMaxDoPerfil={cfg?.fc_max != null} zonas={zonas(fcMax)}
        semanas={semanas} forma={{ condicionamento: f.condicionamento, fadiga: f.fadiga, equilibrio: f.equilibrio, estado: f.estado, serie: f.serie.slice(-90) }}
        zonas28={z28} recordes={recordes}
        recentes={lista.slice(0, 15)}
        plano={planoSemana({ horasSemana: horas4, equilibrio: f.equilibrio, fcMax, criseRecente: (crises ?? []).length > 0, frio: amb?.temp_min != null && Number(amb.temp_min) < 12 })}
        criseRecente={(crises ?? []).length > 0} />
    </>
  );
}
