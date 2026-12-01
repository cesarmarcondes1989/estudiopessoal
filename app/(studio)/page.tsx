import Link from "next/link";
import Head from "@/components/Head";
import Captura from "@/components/Captura";
import ListaTarefas from "@/components/ListaTarefas";
import Recentes from "@/components/Recentes";
import { supabaseServer } from "@/lib/supabase/server";
import { brlCurto } from "@/lib/fmt";
import { MODULOS } from "@/lib/modules";

function saudacao() {
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export default async function Inicio() {
  const supabase = await supabaseServer();
  const [{ data: tarefas }, { data: caps }, { data: hist }] = await Promise.all([
    supabase.from("tarefas").select("id,titulo,modulo,prioridade,prazo,hora,concluida").eq("concluida", false)
      .order("prazo", { ascending: true, nullsFirst: false }).order("criado_em", { ascending: false }).limit(30),
    supabase.from("capturas").select("id,texto,destino,criado_em").order("criado_em", { ascending: false }).limit(5),
    supabase.from("pat_historico").select("mes,liquido,fixo").order("mes", { ascending: false }).limit(2),
  ]);
  const tot = hist?.[0] ? Number(hist[0].liquido) + Number(hist[0].fixo) : null;
  const ant = hist?.[1] ? Number(hist[1].liquido) + Number(hist[1].fixo) : null;
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const paraHoje = (tarefas ?? []).filter((t) => t.prazo && t.prazo <= hoje).length;
  const prontos = MODULOS.filter((m) => m.pronto).length;

  return (
    <>
      <Head titulo={`${saudacao()}, César`} sub="Tudo o que está rodando, num lugar só." />
      <div className="grid gap-3.5 mb-3.5 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
        <Link href="/patrimonio" className="card hover:border-yel"><p className="note text-[13px]">Patrimônio</p><div className="num text-[28px]">{brlCurto(tot)}</div>
          {tot != null && ant != null ? <p className={`text-[13px] ${tot >= ant ? "up" : "dn"}`}>{tot >= ant ? "+" : ""}{brlCurto(tot - ant)} no mês</p> : <p className="note text-[13px]">importe a planilha</p>}</Link>
        <Link href="/tarefas" className="card hover:border-yel"><p className="note text-[13px]">Para hoje</p><div className="num text-[28px]">{paraHoje}</div><p className="note text-[13px]">{tarefas?.length ?? 0} tarefas abertas</p></Link>
        <div className="card"><p className="note text-[13px]">Módulos prontos</p><div className="num text-[28px]">{prontos} de {MODULOS.length}</div><p className="note text-[13px]">os outros chegam por fases</p></div>
      </div>
      <Captura />
      <div className="grid gap-3.5 mt-3.5 lg:grid-cols-[1.6fr_1fr]">
        <div className="card"><div className="card-t">Tarefas <small><Link href="/tarefas" className="hover:text-ink">ver todas</Link></small></div><ListaTarefas tarefas={tarefas ?? []} /></div>
        <div className="grid gap-3.5 content-start">
          <Recentes itens={caps ?? []} />
          <div className="card" style={{ border: "1px dashed var(--color-yel)" }}><div className="card-t">Agente supervisor <small>fase 4</small></div>
            <p>Vai cruzar patrimônio, vagas, mercado e o que você cria, e trazer sugestões aqui para você aprovar.</p></div>
        </div>
      </div>
    </>
  );
}
