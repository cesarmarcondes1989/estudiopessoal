import Link from "next/link";
import Head from "@/components/Head";
import Captura from "@/components/Captura";
import ListaTarefas from "@/components/ListaTarefas";
import Recentes from "@/components/Recentes";
import SeuDia from "@/components/inicio/SeuDia";
import { supabaseServer } from "@/lib/supabase/server";
import { brlCurto } from "@/lib/fmt";
import { hojeSP, listarTarefas, normalizar } from "@/lib/tarefas";
import { indicadores } from "@/lib/patrimonio";
import { coletarPainel } from "@/lib/inicio/painel";
import { recomendacaoGuardada } from "@/lib/inicio/recomendacao";
import { hm } from "@/lib/saude/qualidade";
import Propostas from "@/components/agente/Propostas";

function saudacao() {
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}
const pct = (v: number | null | undefined) => (v == null ? null : `${v >= 0 ? "+" : ""}${v.toFixed(2).replace(".", ",")}%`);
const diaBR = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", timeZone: "America/Sao_Paulo" }).replace(".", "");

export default async function Inicio() {
  const supabase = await supabaseServer();
  const [{ data: tarefas }, { data: caps }, { data: hist }, { data: brief }, { data: props }, ind, painel, { count: abertas }] = await Promise.all([
    listarTarefas((campos) => supabase.from("tarefas").select(campos).eq("concluida", false).order("criado_em", { ascending: false }).limit(5)),
    supabase.from("capturas").select("id,texto,destino,criado_em").order("criado_em", { ascending: false }).limit(5),
    supabase.from("pat_historico").select("mes,liquido,fixo").order("mes", { ascending: false }).limit(2),
    supabase.from("ag_briefings").select("texto").eq("dia", hojeSP()).maybeSingle(),
    supabase.from("ag_propostas").select("id,resumo,motivo,origem,criado_em").eq("status", "pendente").order("criado_em", { ascending: false }).limit(10),
    indicadores(),
    coletarPainel(supabase),
    supabase.from("tarefas").select("id", { count: "exact", head: true }).eq("concluida", false),
  ]);
  const rec = await recomendacaoGuardada(supabase, painel.retrato);
  const tot = hist?.[0] ? Number(hist[0].liquido) + Number(hist[0].fixo) : null;
  const ant = hist?.[1] ? Number(hist[1].liquido) + Number(hist[1].fixo) : null;
  const lista = ((tarefas ?? []) as unknown as Record<string, unknown>[]).map(normalizar);
  const { sono, atividade } = painel.cartoes;

  return (
    <>
      <Head titulo={`${saudacao()}, César`} sub="Tudo o que está rodando, num lugar só." />
      <SeuDia inicial={rec.tabela ? { conteudo: rec.conteudo, criado_em: rec.criado_em, atual: rec.atual } : { conteudo: null, criado_em: null, atual: false, erro: "Rode a migração 0018_inicio.sql no Supabase para ver a recomendação do dia." }} />

      <div className="grid gap-3.5 mb-3.5 grid-cols-2 sm:[grid-template-columns:repeat(auto-fit,minmax(165px,1fr))]">
        <Link href="/patrimonio" className="card hover:border-yel">
          <p className="note text-[13px]">Patrimônio</p><div className="num text-[26px]">{brlCurto(tot)}</div>
          {tot != null && ant != null ? <p className={`text-[13px] ${tot >= ant ? "up" : "dn"}`}>{tot >= ant ? "+" : ""}{brlCurto(tot - ant)} no mês</p> : <p className="note text-[13px]">importe a planilha</p>}
        </Link>
        <div className="card">
          <p className="note text-[13px]">Dólar</p><div className="num text-[26px]">{ind.dolar ? `R$ ${ind.dolar.toFixed(2).replace(".", ",")}` : "—"}</div>
          {ind.dolarVar != null ? <p className={`text-[13px] ${ind.dolarVar >= 0 ? "dn" : "up"}`}>{pct(ind.dolarVar)} hoje</p> : <p className="note text-[13px]">cotação comercial</p>}
        </div>
        <div className="card">
          <p className="note text-[13px]">Ibovespa</p><div className="num text-[26px]">{ind.ibov ? Math.round(ind.ibov.pontos).toLocaleString("pt-BR") : "—"}</div>
          {ind.ibov?.variacao != null ? <p className={`text-[13px] ${ind.ibov.variacao >= 0 ? "up" : "dn"}`}>{pct(ind.ibov.variacao)} hoje</p> : <p className="note text-[13px]">pontos</p>}
        </div>
        <Link href="/saude" className="card hover:border-teal">
          <p className="note text-[13px]">Último sono</p>
          {sono ? (<>
            <div className="num text-[26px]">{hm(sono.horas)}</div>
            <p className="text-[13px]"><span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: sono.cor }} />{sono.rotulo} · {sono.nota} <span className="note">· {diaBR(sono.dia)}</span></p>
          </>) : (<><div className="num text-[26px]">—</div><p className="note text-[13px]">configure o Atalho na Saúde</p></>)}
        </Link>
        <Link href="/atividades" className="card hover:border-teal">
          <p className="note text-[13px]">Atividade de hoje</p>
          {atividade.feitas.length ? (<>
            <div className="num text-[26px]">{atividade.feitas.reduce((t, a) => t + a.km, 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km</div>
            <p className="text-[13px] up truncate">✓ {atividade.feitas[0].nome}</p>
          </>) : atividade.previsto ? (<>
            <div className="text-[17px] font-bold leading-tight mt-1">{atividade.previsto.titulo}</div>
            <p className="note text-[13px]">{atividade.previsto.minutos ? `previsto · ${atividade.previsto.minutos} min` : "previsto"}{atividade.estado ? ` · ${atividade.estado}` : ""}</p>
          </>) : (<><div className="num text-[26px]">—</div><p className="note text-[13px]">{atividade.temStrava ? "nada hoje" : "conecte o Strava"}</p></>)}
        </Link>
      </div>

      <Captura />
      <div className="grid gap-3.5 mt-3.5 lg:grid-cols-[1.6fr_1fr]">
        <div className="card"><div className="card-t">Últimas tarefas abertas <small><Link href="/tarefas" className="hover:text-ink">ver todas ({abertas ?? 0})</Link></small></div><ListaTarefas tarefas={lista} /></div>
        <div className="grid gap-3.5 content-start">
          <div className="card" style={{ borderColor: "var(--color-yel)" }}>
            <div className="card-t">Agente <small><Link href="/agente" className="hover:text-ink">abrir</Link></small></div>
            {brief?.texto
              ? <p className="whitespace-pre-wrap leading-relaxed line-clamp-[10]">{brief.texto}</p>
              : <p className="note">Sem briefing hoje. <Link href="/agente" className="text-teal font-semibold">Gerar no Agente</Link></p>}
            {(props?.length ?? 0) > 0 && <><p className="note mt-3 mb-1">Propostas esperando você</p><Propostas itens={props ?? []} compacto /></>}
          </div>
          <Recentes itens={caps ?? []} />
        </div>
      </div>
    </>
  );
}
