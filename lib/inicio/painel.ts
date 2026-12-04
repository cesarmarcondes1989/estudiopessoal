import type { SupabaseClient } from "@supabase/supabase-js";
import { avaliarNoite, resumoSono, type NoiteSono } from "@/lib/saude/qualidade";
import { nomeCategoria } from "@/lib/saude/comum";
import { FC_MAX_PADRAO, forma, planoSemana } from "@/lib/atividades/calc";
import { hojeSP } from "@/lib/tarefas";

// Junta o "agora" de cada módulo para a tela inicial: o que aparece nos cartões e o retrato
// compacto que vai para a IA escrever a recomendação do dia.

const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const desde = (dias: number) => new Date(Date.now() - dias * 864e5).toISOString();
const diaSP = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export async function coletarPainel(sb: SupabaseClient) {
  const hoje = hojeSP();
  const diaSemana = DIAS[new Date(hoje + "T12:00:00").getDay()];
  const ok = <T,>(r: { data: T | null; error: unknown }) => (r.error ? null : r.data);
  const [sono, sint, rem, ref, amb, atv, cfg, tar] = await Promise.all([
    sb.from("saude_sono").select("*").gte("dia", desde(15).slice(0, 10)).order("dia", { ascending: false }),
    sb.from("saude_sintomas").select("quando,tipo,intensidade,usou_remedio").gte("quando", desde(14)).order("quando", { ascending: false }),
    sb.from("saude_remedios").select("quando,nome").gte("quando", desde(3)).order("quando", { ascending: false }),
    sb.from("saude_refeicoes").select("quando,descricao,categorias").gte("quando", desde(30)).order("quando", { ascending: false }).limit(300),
    sb.from("saude_ambiente").select("dia,temp_min,temp_max,umidade,pm25").eq("dia", hoje).maybeSingle(),
    sb.from("atv_atividades").select("id,nome,tipo,inicio,distancia_m,tempo_mov_s,elevacao_m,trimp").gte("inicio", desde(200)).order("inicio", { ascending: false }).limit(2000),
    sb.from("saude_config").select("fc_max").maybeSingle(),
    sb.from("tarefas").select("id,titulo,prazo,prioridade").eq("concluida", false).limit(500),
  ]);

  // sono
  const noites = ((ok(sono) ?? []) as NoiteSono[]).map((n) => ({ ...n, horas: n.horas == null ? null : Number(n.horas) }));
  const ultima = noites.find((n) => n.horas != null) ?? null;
  const avUltima = ultima ? avaliarNoite(ultima) : null;
  const rs = resumoSono(noites);

  // asma e comida
  const sintomas = (ok(sint) ?? []) as { quando: string; tipo: string; intensidade: number; usou_remedio: boolean }[];
  const crises7 = sintomas.filter((s) => s.tipo === "asma" && s.quando >= desde(7));
  const refeicoes = (ok(ref) ?? []) as { quando: string; descricao: string; categorias: string[] }[];
  const conta = (l: typeof refeicoes) => { const m = new Map<string, number>(); l.forEach((r) => r.categorias?.forEach((c) => m.set(c, (m.get(c) ?? 0) + 1))); return m; };
  const r3 = refeicoes.filter((r) => r.quando >= desde(3)), r30 = refeicoes.filter((r) => r.quando < desde(3));
  const c3 = conta(r3), c30 = conta(r30);
  const diasBase = Math.max(1, new Set(r30.map((r) => diaSP(r.quando))).size);
  const comida3d = [...c3].map(([c, n]) => ({ categoria: nomeCategoria(c), vezes_3d: n, media_3d_antes: Math.round(((c30.get(c) ?? 0) / diasBase) * 3 * 10) / 10 }))
    .sort((a, b) => b.vezes_3d - a.vezes_3d).slice(0, 8);

  // treino
  const atividades = ((ok(atv) ?? []) as { id: number; nome: string; tipo: string; inicio: string; distancia_m: number; tempo_mov_s: number; elevacao_m: number; trimp: number | null }[])
    .map((a) => ({ ...a, distancia_m: Number(a.distancia_m), elevacao_m: Number(a.elevacao_m), trimp: a.trimp == null ? null : Number(a.trimp) }));
  const temStrava = atividades.length > 0;
  const f = temStrava ? forma(atividades) : null;
  const horas4 = atividades.filter((a) => a.inicio >= desde(28)).reduce((t, a) => t + a.tempo_mov_s, 0) / 3600 / 4;
  const ar = ok(amb) as { temp_min: number | null; temp_max: number | null; umidade: number | null; pm25: number | null } | null;
  const plano = f ? planoSemana({ horasSemana: horas4, equilibrio: f.equilibrio, fcMax: (ok(cfg) as { fc_max: number | null } | null)?.fc_max ?? FC_MAX_PADRAO, criseRecente: sintomas.some((s) => s.tipo === "asma" && s.quando >= desde(3)), frio: ar?.temp_min != null && Number(ar.temp_min) < 12 }) : [];
  const treinoHoje = plano.find((t) => t.dia === diaSemana) ?? null;
  const feitasHoje = atividades.filter((a) => diaSP(a.inicio) === hoje);
  const ultimaAtv = atividades[0] ?? null;

  // tarefas
  const tarefas = (ok(tar) ?? []) as { id: number; titulo: string; prazo: string | null; prioridade: boolean }[];
  const atrasadas = tarefas.filter((t) => t.prazo && t.prazo < hoje), deHoje = tarefas.filter((t) => t.prazo === hoje || (!t.prazo && t.prioridade));

  const cartoes = {
    sono: ultima && avUltima ? { dia: ultima.dia, horas: Number(ultima.horas), nota: avUltima.nota, rotulo: avUltima.rotulo, cor: avUltima.cor, motivo: avUltima.motivos[0] ?? null } : null,
    atividade: {
      feitas: feitasHoje.map((a) => ({ nome: a.nome, km: Math.round(a.distancia_m / 100) / 10, min: Math.round(a.tempo_mov_s / 60) })),
      previsto: treinoHoje ? { titulo: treinoHoje.titulo, minutos: treinoHoje.minutos } : null,
      estado: f?.estado.rotulo ?? null, temStrava,
    },
  };

  // retrato para a IA (sem nada que mude a cada segundo, para o hash só mudar quando os dados mudarem)
  const retrato = {
    hoje, dia_da_semana: diaSemana,
    sono: ultima ? { noite_de: ultima.dia, horas: ultima.horas, nota: avUltima?.nota, qualidade: avUltima?.rotulo, motivos: avUltima?.motivos, deitou: ultima.deitou, acordou: ultima.acordou,
      media_7_noites_h: rs.horas7 && Math.round(rs.horas7 * 10) / 10, nota_media_7: rs.nota7, noites_curtas_7: rs.curtas7 } : "sem dados de sono",
    asma: { crises_7d: crises7.map((c) => ({ dia: c.quando.slice(0, 16), intensidade: c.intensidade, usou_remedio: c.usou_remedio })), remedios_3d: ((ok(rem) ?? []) as { quando: string; nome: string }[]).map((r) => `${r.nome} ${r.quando.slice(0, 16)}`) },
    comida: { refeicoes_3d: r3.length, ultimas: r3.slice(0, 6).map((r) => r.descricao?.slice(0, 80)), categorias_3d_vs_normal: comida3d },
    ar_hoje: ar ? { temp_min: ar.temp_min, temp_max: ar.temp_max, umidade: ar.umidade, pm25: ar.pm25 } : null,
    treino: temStrava ? { estado: f?.estado.rotulo, equilibrio_forma: f?.equilibrio, previsto_hoje: treinoHoje ? `${treinoHoje.titulo} (${treinoHoje.minutos} min)` : null,
      feito_hoje: cartoes.atividade.feitas, ultimo: ultimaAtv ? `${ultimaAtv.nome} em ${diaSP(ultimaAtv.inicio)}, ${Math.round(ultimaAtv.distancia_m / 1000)} km` : null } : "Strava não conectado",
    tarefas: { abertas: tarefas.length, atrasadas: atrasadas.length, hoje: deHoje.slice(0, 6).map((t) => t.titulo), atrasadas_exemplos: atrasadas.slice(0, 4).map((t) => t.titulo) },
  };
  return { cartoes, retrato };
}
