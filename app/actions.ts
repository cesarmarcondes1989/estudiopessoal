"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { Entendimento } from "@/lib/captura";
import { DESTINOS } from "@/lib/modules";
import { AlteracaoTarefa, DadosTarefa } from "@/lib/tarefas";

// Confirma uma captura: grava em capturas e, se for ação, cria a tarefa.
export async function confirmarCaptura(texto: string, ent: unknown, destino: string) {
  const e = Entendimento.parse(ent);
  if (!(DESTINOS as readonly string[]).includes(destino)) throw new Error("destino inválido");
  const supabase = await supabaseServer();
  let tarefa_id: number | null = null;
  if (e.eh_tarefa || destino === "Tarefas") {
    const { data, error } = await supabase.from("tarefas")
      .insert({ titulo: e.titulo, notas: e.notas ?? null, modulo: destino, prioridade: e.prioridade, prazo: e.prazo, hora: e.hora })
      .select("id").single();
    if (error) throw new Error(error.message);
    tarefa_id = data.id;
  }
  const { error } = await supabase.from("capturas").insert({
    texto, destino, tipo: e.tipo, tarefa_id,
    dados: { valor: e.valor, prazo: e.prazo, hora: e.hora, prioridade: e.prioridade },
  });
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
  return { tarefa: tarefa_id != null };
}

export async function marcarTarefa(id: number, concluida: boolean) {
  const supabase = await supabaseServer();
  const { error } = await supabase.from("tarefas")
    .update({ concluida, concluida_em: concluida ? new Date().toISOString() : null, atualizado_em: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

export async function apagarTarefa(id: number) {
  const supabase = await supabaseServer();
  const { error } = await supabase.from("tarefas").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

// Cria (id null) ou edita uma tarefa com todos os detalhes.
export async function salvarTarefa(id: number | null, dados: unknown) {
  const d = DadosTarefa.parse(dados);
  const supabase = await supabaseServer();
  const linha = {
    titulo: d.titulo, notas: d.notas?.trim() || null, modulo: d.modulo ?? "Tarefas", prioridade: d.prioridade ?? 0,
    prazo: d.prazo || null, hora: d.prazo && d.hora ? d.hora : null, subtarefas: d.subtarefas ?? [],
    atualizado_em: new Date().toISOString(),
  };
  const q = id == null ? supabase.from("tarefas").insert(linha) : supabase.from("tarefas").update(linha).eq("id", id);
  const { error } = await q;
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

// Marca um item do checklist sem abrir o editor.
export async function marcarSubtarefa(id: number, indice: number, feita: boolean) {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("tarefas").select("subtarefas").eq("id", id).single();
  if (error) throw new Error(error.message);
  const subs = Array.isArray(data.subtarefas) ? [...data.subtarefas] : [];
  if (!subs[indice]) throw new Error("item não encontrado");
  subs[indice] = { ...subs[indice], feita };
  const { error: e2 } = await supabase.from("tarefas").update({ subtarefas: subs, atualizado_em: new Date().toISOString() }).eq("id", id);
  if (e2) throw new Error(e2.message);
  revalidatePath("/", "layout");
}

// ── Agente: você decide cada proposta ──
export async function decidirProposta(id: number, aplicar: boolean) {
  const supabase = await supabaseServer();
  const { data: p, error } = await supabase.from("ag_propostas").select("id,acao,dados,status").eq("id", id).single();
  if (error) throw new Error(error.message);
  if (p.status !== "pendente") return;
  if (aplicar) {
    const dados = (p.dados ?? {}) as Record<string, unknown>;
    const agora = new Date().toISOString();
    if (p.acao === "criar_tarefa") {
      const d = DadosTarefa.parse(dados);
      const { error: e } = await supabase.from("tarefas").insert({
        titulo: d.titulo, notas: d.notas ?? null, modulo: d.modulo ?? "Tarefas", prioridade: d.prioridade ?? 0,
        prazo: d.prazo ?? null, hora: d.prazo ? d.hora ?? null : null, subtarefas: d.subtarefas ?? [],
      });
      if (e) throw new Error(e.message);
    } else if (p.acao === "atualizar_tarefa") {
      const alt = AlteracaoTarefa.parse(dados.alteracoes ?? {});
      const { error: e } = await supabase.from("tarefas").update({ ...alt, atualizado_em: agora }).eq("id", Number(dados.id));
      if (e) throw new Error(e.message);
    } else if (p.acao === "concluir_tarefa") {
      const { error: e } = await supabase.from("tarefas").update({ concluida: true, concluida_em: agora, atualizado_em: agora }).eq("id", Number(dados.id));
      if (e) throw new Error(e.message);
    }
  }
  const { error: e3 } = await supabase.from("ag_propostas")
    .update({ status: aplicar ? "aplicada" : "recusada", decidido_em: new Date().toISOString() }).eq("id", id);
  if (e3) throw new Error(e3.message);
  revalidatePath("/", "layout");
}

/** "Seu dia" da tela inicial: refaz a recomendação só se os dados mudaram (ou se pedir para forçar). */
export async function atualizarSeuDia(forcar = false) {
  const { coletarPainel } = await import("@/lib/inicio/painel");
  const { gerarRecomendacao, recomendacaoGuardada } = await import("@/lib/inicio/recomendacao");
  const supabase = await supabaseServer();
  const { retrato } = await coletarPainel(supabase);
  const g = await recomendacaoGuardada(supabase, retrato);
  if (!g.tabela) return { ok: false as const, erro: "Rode a migração 0018_inicio.sql no Supabase." };
  if (g.atual && g.conteudo && !forcar) return { ok: true as const, conteudo: g.conteudo, criado_em: g.criado_em };
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false as const, erro: "Falta a ANTHROPIC_API_KEY na Vercel." };
  try {
    const conteudo = await gerarRecomendacao(supabase, retrato);
    return { ok: true as const, conteudo, criado_em: new Date().toISOString() };
  } catch (e) {
    return { ok: false as const, erro: `Não consegui montar a recomendação agora (${(e as Error).message.slice(0, 120)}).` };
  }
}
