import type { SupabaseClient } from "@supabase/supabase-js";
import { db } from "@/lib/estudio/supabase";
import { FC_MAX_PADRAO, FC_REP_PADRAO, tempoNasZonas, trimp } from "./calc";

// Strava: OAuth, renovação do token, importação das atividades e da FC de cada uma.
// As chaves ficam em atv_strava_tokens (só o servidor lê). Limite da API: ~100 pedidos a cada 15 min.

const API = "https://www.strava.com/api/v3";
export const stravaConfigurado = () => Boolean(process.env.STRAVA_CLIENT_ID && process.env.STRAVA_CLIENT_SECRET);
export const urlRetorno = (origem: string) => `${origem}/api/atividades/strava/retorno`;

export function urlAutorizar(origem: string, estado: string) {
  const u = new URL("https://www.strava.com/oauth/authorize");
  u.searchParams.set("client_id", process.env.STRAVA_CLIENT_ID!);
  u.searchParams.set("redirect_uri", urlRetorno(origem));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("approval_prompt", "auto");
  u.searchParams.set("scope", "read,activity:read_all");
  u.searchParams.set("state", estado);
  return u.toString();
}

type Token = { access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number; firstname?: string; lastname?: string; profile_medium?: string } };
async function pedirToken(corpo: Record<string, string>): Promise<Token> {
  const r = await fetch("https://www.strava.com/oauth/token", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_id: process.env.STRAVA_CLIENT_ID, client_secret: process.env.STRAVA_CLIENT_SECRET, ...corpo }),
  });
  if (!r.ok) throw new Error(`Strava recusou (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

/** Troca o código do retorno pelo token e guarda a conexão. */
export async function conectar(sessao: SupabaseClient, userId: string, codigo: string) {
  const t = await pedirToken({ code: codigo, grant_type: "authorization_code" });
  if (!t.athlete) throw new Error("Strava não devolveu o atleta.");
  const { error } = await db().from("atv_strava_tokens").upsert({
    user_id: userId, athlete_id: t.athlete.id, access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at, atualizado_em: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  const { error: e2 } = await sessao.from("atv_conexao").upsert({
    athlete_id: t.athlete.id, nome: [t.athlete.firstname, t.athlete.lastname].filter(Boolean).join(" ") || null, foto: t.athlete.profile_medium ?? null, erro: null, conectado_em: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (e2) throw new Error(e2.message);
}

async function tokenValido(userId: string): Promise<string> {
  const admin = db();
  const { data } = await admin.from("atv_strava_tokens").select("access_token,refresh_token,expires_at").eq("user_id", userId).maybeSingle();
  if (!data) throw new Error("Strava não conectado.");
  if (Number(data.expires_at) - 120 > Date.now() / 1000) return data.access_token;
  const t = await pedirToken({ refresh_token: data.refresh_token, grant_type: "refresh_token" });
  await admin.from("atv_strava_tokens").update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at, atualizado_em: new Date().toISOString() }).eq("user_id", userId);
  return t.access_token;
}

async function api<T>(token: string, caminho: string): Promise<T> {
  const r = await fetch(API + caminho, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  if (r.status === 429) throw new Error("O Strava pediu uma pausa (limite de pedidos). Continua na próxima sincronização.");
  if (!r.ok) throw new Error(`Strava ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

type AtvStrava = {
  id: number; name: string; type: string; sport_type?: string; start_date: string; distance: number; moving_time: number; elapsed_time: number;
  total_elevation_gain: number; average_speed?: number; max_speed?: number; average_heartrate?: number; max_heartrate?: number;
  average_watts?: number; weighted_average_watts?: number; kilojoules?: number; has_heartrate?: boolean; map?: { summary_polyline?: string };
};

/**
 * Sincroniza: atividades novas (ou o histórico inteiro na primeira vez, em várias rodadas) e as zonas de FC
 * de até `maxZonas` atividades que ainda não têm. `sb` grava com o dono certo (sessão ou chave presa ao usuário).
 */
export async function sincronizar(sb: SupabaseClient, userId: string, maxZonas = 25) {
  const token = await tokenValido(userId);
  const [{ data: cfg }, { data: con }, { data: ultima }] = await Promise.all([
    sb.from("saude_config").select("fc_max,fc_repouso").maybeSingle(),
    sb.from("atv_conexao").select("importou_tudo").maybeSingle(),
    sb.from("atv_atividades").select("inicio").order("inicio", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const fcMax = cfg?.fc_max ?? FC_MAX_PADRAO, fcRep = cfg?.fc_repouso ?? FC_REP_PADRAO;
  let novas = 0, pedidos = 0;
  const gravar = async (lista: AtvStrava[]) => {
    if (!lista.length) return;
    const linhas = lista.map((a) => ({
      id: a.id, fonte: "strava", nome: a.name, tipo: a.sport_type || a.type, inicio: a.start_date,
      distancia_m: a.distance, tempo_mov_s: a.moving_time, tempo_total_s: a.elapsed_time, elevacao_m: a.total_elevation_gain,
      vel_media: a.average_speed ?? null, vel_max: a.max_speed ?? null, fc_media: a.average_heartrate ?? null, fc_max: a.max_heartrate ?? null,
      potencia_media: a.average_watts ?? null, potencia_norm: a.weighted_average_watts ?? null, kj: a.kilojoules ?? null,
      trimp: trimp(a.moving_time / 60, a.average_heartrate ?? null, fcMax, fcRep), polyline: a.map?.summary_polyline ?? null,
    }));
    const { error } = await sb.from("atv_atividades").upsert(linhas, { onConflict: "id" });
    if (error) throw new Error(error.message);
    novas += linhas.length;
  };

  if (!con?.importou_tudo) {
    // histórico: do mais novo para o mais antigo, 200 por página, até 8 páginas por rodada
    const { count } = await sb.from("atv_atividades").select("id", { count: "exact", head: true });
    let pagina = Math.floor((count ?? 0) / 200) + 1, acabou = false;
    for (let i = 0; i < 8; i++, pagina++) {
      const lista = await api<AtvStrava[]>(token, `/athlete/activities?per_page=200&page=${pagina}`); pedidos++;
      await gravar(lista);
      if (lista.length < 200) { acabou = true; break; }
    }
    if (acabou) await sb.from("atv_conexao").update({ importou_tudo: true }).not("user_id", "is", null);
  } else {
    const depois = ultima?.inicio ? Math.floor(new Date(ultima.inicio).getTime() / 1000) - 3600 : 0;
    for (let pagina = 1; pagina <= 5; pagina++) {
      const lista = await api<AtvStrava[]>(token, `/athlete/activities?per_page=100&page=${pagina}&after=${depois}`); pedidos++;
      await gravar(lista);
      if (lista.length < 100) break;
    }
  }

  // zonas: série de FC das atividades mais recentes que ainda não têm
  const { data: semZona } = await sb.from("atv_atividades").select("id,fc_media").is("zonas_s", null).not("fc_media", "is", null)
    .order("inicio", { ascending: false }).limit(maxZonas);
  let zonasFeitas = 0;
  for (const a of semZona ?? []) {
    try {
      const s = await api<{ time?: { data: number[] }; heartrate?: { data: number[] } }>(token, `/activities/${a.id}/streams?keys=time,heartrate&key_by_type=true`); pedidos++;
      const z = s.time?.data && s.heartrate?.data ? tempoNasZonas(s.time.data, s.heartrate.data, fcMax) : [0, 0, 0, 0, 0];
      await sb.from("atv_atividades").update({ zonas_s: z }).eq("id", a.id);
      zonasFeitas++;
    } catch (e) {
      if ((e as Error).message.includes("pausa")) break;
    }
  }
  await sb.from("atv_conexao").update({ ultima_sync: new Date().toISOString(), erro: null }).not("user_id", "is", null);
  return { novas, zonasFeitas, pedidos };
}

/** Desconecta: avisa o Strava e apaga as chaves e as atividades importadas (regra do Strava). */
export async function desconectar(sb: SupabaseClient, userId: string) {
  try { const t = await tokenValido(userId); await fetch("https://www.strava.com/oauth/deauthorize", { method: "POST", headers: { authorization: `Bearer ${t}` } }); } catch {}
  await db().from("atv_strava_tokens").delete().eq("user_id", userId);
  await sb.from("atv_atividades").delete().eq("fonte", "strava");
  await sb.from("atv_conexao").delete().not("user_id", "is", null);
}
