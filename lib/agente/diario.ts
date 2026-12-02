import type { SupabaseClient } from "@supabase/supabase-js";
import { PEDIDO_BRIEFING, rodarAgente } from "./supervisor";
import { hojeSP } from "@/lib/tarefas";

// Rotina do dia (botão "Gerar briefing" e cron das 7h): briefing + uma proposta de solução
// para cada tarefa parada há mais de 2 dias.

export const DIAS_PARADA = 2;     // tarefa sem mexer há mais de 2 dias
const DIAS_SEM_INSISTIR = 7;      // depois de propor algo para uma tarefa, espera 7 dias
const MAX_POR_DIA = 5;

export type Parada = { id: number; titulo: string; prazo: string | null; dias: number };

// Abertas, criadas e sem alteração há mais de 2 dias, e que não estão agendadas para o futuro.
// Ficam de fora as que já têm proposta pendente ou receberam proposta nos últimos 7 dias.
export async function tarefasParadas(sb: SupabaseClient): Promise<Parada[]> {
  const limite = new Date(Date.now() - DIAS_PARADA * 864e5).toISOString();
  const hoje = hojeSP();
  const [{ data: tarefas, error }, { data: props }] = await Promise.all([
    sb.from("tarefas").select("id,titulo,prazo,criado_em,atualizado_em").eq("concluida", false)
      .lt("criado_em", limite).lt("atualizado_em", limite).order("atualizado_em", { ascending: true }).limit(100),
    sb.from("ag_propostas").select("tarefa_id,status,criado_em").not("tarefa_id", "is", null)
      .gte("criado_em", new Date(Date.now() - DIAS_SEM_INSISTIR * 864e5).toISOString()),
  ]);
  if (error) throw new Error(error.message);
  const recentes = new Set((props ?? []).map((p) => p.tarefa_id as number));
  const { data: pendentes } = await sb.from("ag_propostas").select("tarefa_id").eq("status", "pendente").not("tarefa_id", "is", null);
  (pendentes ?? []).forEach((p) => recentes.add(p.tarefa_id as number));
  return (tarefas ?? [])
    .filter((t) => (!t.prazo || t.prazo < hoje) && !recentes.has(t.id))
    .slice(0, MAX_POR_DIA)
    .map((t) => ({ id: t.id, titulo: t.titulo, prazo: t.prazo, dias: Math.floor((Date.now() - new Date(t.atualizado_em).getTime()) / 864e5) }));
}

export function pedidoDoDia(paradas: Parada[]) {
  if (!paradas.length) return PEDIDO_BRIEFING;
  const lista = paradas.map((p) => `- id ${p.id}: "${p.titulo}" — parada há ${p.dias} dias${p.prazo ? `, prazo era ${p.prazo}` : ", sem prazo"}`).join("\n");
  return `${PEDIDO_BRIEFING}

Além disso, estas tarefas estão paradas há mais de ${DIAS_PARADA} dias:
${lista}

Para CADA uma delas, consulte o contexto (ver_tarefas e o módulo relacionado) e registre exatamente uma proposta de solução, escolhendo a que mais destrava:
- propor_atualizar_tarefa com um prazo novo e realista, um detalhamento mais claro e/ou um checklist que quebre a tarefa em passos pequenos (o primeiro passo deve caber em 15 minutos);
- propor_concluir_tarefa, se houver sinal de que já foi feita;
- propor_criar_tarefa com tarefa_id preenchido, se o que trava é uma etapa anterior que não existe como tarefa.
Essas propostas não contam no limite de 3 do briefing. No texto do briefing, cite em uma linha que há propostas para as tarefas paradas.`;
}

export async function executarDiario(sb: SupabaseClient, origem: "briefing" | "rotina") {
  const paradas = await tarefasParadas(sb);
  const r = await rodarAgente([{ role: "user", content: pedidoDoDia(paradas) }], { supabase: sb, conversaId: null, origem });
  const { error } = await sb.from("ag_briefings").upsert({ dia: hojeSP(), texto: r.texto, criado_em: new Date().toISOString() }, { onConflict: "user_id,dia" });
  if (error) throw new Error(error.message);
  return { texto: r.texto, paradas: paradas.length, passos: r.passos.length };
}
