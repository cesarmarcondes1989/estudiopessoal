import Head from "@/components/Head";
import Captura from "@/components/Captura";
import ListaTarefas, { NovaTarefa } from "@/components/ListaTarefas";
import Recentes from "@/components/Recentes";
import { supabaseServer } from "@/lib/supabase/server";
import { listarTarefas, normalizar } from "@/lib/tarefas";

// tarefas concluídas nos últimos 7 dias continuam visíveis
const semanaPassada = () => new Date(Date.now() - 7 * 864e5).toISOString();

export default async function Tarefas() {
  const supabase = await supabaseServer();
  const [{ data: tarefas }, { data: caps }] = await Promise.all([
    listarTarefas((campos) => supabase.from("tarefas").select(campos)
      .or(`concluida.eq.false,concluida_em.gte.${semanaPassada()}`)
      .order("prazo", { ascending: true, nullsFirst: false }).order("criado_em", { ascending: false })),
    supabase.from("capturas").select("id,texto,destino,criado_em").order("criado_em", { ascending: false }).limit(8),
  ]);
  const lista = ((tarefas ?? []) as unknown as Record<string, unknown>[]).map(normalizar);
  const abertas = lista.filter((t) => !t.concluida).length;
  return (
    <>
      <Head titulo="Tarefas" sub="Escreva do jeito que vier. O Studio separa o que é tarefa e guarda o resto no módulo certo." />
      <Captura />
      <div className="grid gap-3.5 mt-3.5 lg:grid-cols-[1.6fr_1fr]">
        <div className="card"><div className="card-t">Tarefas <small className="flex gap-3 items-center">{abertas} abertas <NovaTarefa /></small></div><ListaTarefas tarefas={lista} mostrarFeitas /></div>
        <Recentes itens={caps ?? []} />
      </div>
    </>
  );
}
