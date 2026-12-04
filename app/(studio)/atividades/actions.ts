"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { desconectar, sincronizar } from "@/lib/atividades/strava";
import { FC_MAX_PADRAO, FC_REP_PADRAO, trimp } from "@/lib/atividades/calc";
import { hojeSP } from "@/lib/tarefas";

async function usuario() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sessão expirada.");
  return { supabase, uid: user.id };
}

// Devolve o erro em vez de lançar: em produção o Next esconde a mensagem de erros lançados.
export async function sincronizarAgora(): Promise<{ ok: true; novas: number; zonasFeitas: number } | { ok: false; erro: string }> {
  const { supabase, uid } = await usuario();
  try {
    const r = await sincronizar(supabase, uid, 25);
    revalidatePath("/atividades");
    return { ok: true, novas: r.novas, zonasFeitas: r.zonasFeitas };
  } catch (e) {
    const erro = (e as Error).message.slice(0, 300);
    await supabase.from("atv_conexao").update({ erro }).eq("user_id", uid);
    revalidatePath("/atividades");
    return { ok: false, erro };
  }
}

export async function desconectarStrava() {
  const { supabase, uid } = await usuario();
  await desconectar(supabase, uid);
  revalidatePath("/atividades");
}

/** FC máxima ou de repouso mudou: refaz a carga de tudo e marca as zonas para recalcular aos poucos. */
export async function recalcularZonas() {
  const { supabase } = await usuario();
  const { data: cfg } = await supabase.from("saude_config").select("fc_max,fc_repouso").maybeSingle();
  const fcMax = cfg?.fc_max ?? FC_MAX_PADRAO, fcRep = cfg?.fc_repouso ?? FC_REP_PADRAO;
  const { data } = await supabase.from("atv_atividades").select("id,tempo_mov_s,fc_media").limit(5000);
  for (const a of data ?? []) {
    await supabase.from("atv_atividades").update({ trimp: trimp(a.tempo_mov_s / 60, a.fc_media == null ? null : Number(a.fc_media), fcMax, fcRep), zonas_s: null }).eq("id", a.id);
  }
  revalidatePath("/atividades");
}

/** Transforma o plano da semana em tarefas (uma por dia de treino, com a data e o detalhe). */
export async function planoParaTarefas(treinos: unknown) {
  const lista = z.array(z.object({ dia: z.string(), titulo: z.string().max(200), detalhe: z.string().max(1000), minutos: z.number() })).max(7).parse(treinos);
  const { supabase } = await usuario();
  const nomes = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const hoje = new Date(hojeSP() + "T12:00:00");
  const linhas = lista.filter((t) => t.minutos > 0).map((t) => {
    const alvo = nomes.indexOf(t.dia), d = new Date(hoje);
    d.setDate(d.getDate() + ((alvo - d.getDay() + 7) % 7));
    return { titulo: `🚴 ${t.titulo}${t.minutos ? ` (${t.minutos} min)` : ""}`, notas: t.detalhe, modulo: "Tarefas", prazo: d.toISOString().slice(0, 10) };
  });
  const { error } = await supabase.from("tarefas").insert(linhas);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
  return linhas.length;
}

export async function compartilharComAgente(sim: boolean) {
  const { supabase, uid } = await usuario();
  const { error } = await supabase.from("atv_conexao").update({ compartilhar_agente: sim }).eq("user_id", uid);
  if (error) throw new Error(error.message);
  revalidatePath("/atividades");
}
