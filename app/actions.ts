"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { Entendimento } from "@/lib/captura";
import { DESTINOS } from "@/lib/modules";

// Confirma uma captura: grava em capturas e, se for ação, cria a tarefa.
export async function confirmarCaptura(texto: string, ent: unknown, destino: string) {
  const e = Entendimento.parse(ent);
  if (!(DESTINOS as readonly string[]).includes(destino)) throw new Error("destino inválido");
  const supabase = await supabaseServer();
  let tarefa_id: number | null = null;
  if (e.eh_tarefa || destino === "Tarefas") {
    const { data, error } = await supabase.from("tarefas")
      .insert({ titulo: e.titulo, modulo: destino, prioridade: e.prioridade, prazo: e.prazo, hora: e.hora })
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
    .update({ concluida, concluida_em: concluida ? new Date().toISOString() : null }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

export async function apagarTarefa(id: number) {
  const supabase = await supabaseServer();
  const { error } = await supabase.from("tarefas").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}
