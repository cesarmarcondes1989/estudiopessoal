import Link from "next/link";
import type Anthropic from "@anthropic-ai/sdk";
import Head from "@/components/Head";
import Chat from "@/components/agente/Chat";
import Briefing from "@/components/agente/Briefing";
import Propostas from "@/components/agente/Propostas";
import { supabaseServer } from "@/lib/supabase/server";
import { paraTela } from "@/lib/agente/supervisor";
import { hojeSP } from "@/lib/tarefas";

const horaSP = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

export default async function Agente({ searchParams }: { searchParams: Promise<{ c?: string; nova?: string }> }) {
  const { c, nova } = await searchParams;
  const supabase = await supabaseServer();
  const [{ data: brief }, { data: props }, { data: convs }] = await Promise.all([
    supabase.from("ag_briefings").select("texto,criado_em").eq("dia", hojeSP()).maybeSingle(),
    supabase.from("ag_propostas").select("id,resumo,motivo,origem,criado_em").eq("status", "pendente").order("criado_em", { ascending: false }),
    supabase.from("ag_conversas").select("id,titulo,atualizado_em").order("atualizado_em", { ascending: false }).limit(12),
  ]);
  const atualId = nova ? null : c ?? convs?.[0]?.id ?? null;
  const { data: atual } = atualId ? await supabase.from("ag_conversas").select("id,mensagens").eq("id", atualId).maybeSingle() : { data: null };
  const falas = atual ? paraTela(atual.mensagens as Anthropic.Beta.BetaMessageParam[]) : [];

  return (
    <>
      <Head titulo="Agente supervisor" sub="Ele lê todos os módulos, cruza as informações e propõe ações. Nada muda sem o seu Aplicar." />
      {!process.env.ANTHROPIC_API_KEY && <div className="card mb-3.5" style={{ borderColor: "var(--color-red)" }}>Configure <b>ANTHROPIC_API_KEY</b> na Vercel para ligar o agente.</div>}
      <div className="grid gap-3.5 lg:grid-cols-[1.5fr_1fr] items-start">
        <div className="card">
          <div className="card-t">Conversa
            <small className="flex gap-3 items-center">
              {convs && convs.length > 0 && (
                <details className="relative">
                  <summary className="cursor-pointer hover:text-ink list-none">Anteriores ▾</summary>
                  <div className="absolute right-0 top-6 z-20 bg-bg2 border border-line rounded-[10px] p-1.5 w-[280px] max-h-80 overflow-y-auto">
                    {convs.map((x) => (
                      <Link key={x.id} href={`/agente?c=${x.id}`} className={`block px-2.5 py-2 rounded-lg hover:bg-bg3 text-ink truncate ${x.id === atualId ? "bg-bg3" : ""}`}>{x.titulo}</Link>
                    ))}
                  </div>
                </details>
              )}
              <Link href="/agente?nova=1" className="font-semibold text-teal">+ Nova</Link>
            </small>
          </div>
          <Chat key={atualId ?? "nova"} conversaId={atualId} falasIniciais={falas} />
        </div>
        <div className="grid gap-3.5">
          <div className="card" style={{ borderColor: "var(--color-yel)" }}>
            <div className="card-t">Briefing de hoje</div>
            <Briefing texto={brief?.texto ?? null} quando={brief ? horaSP(brief.criado_em) : null} />
          </div>
          <div className="card">
            <div className="card-t">Propostas <small>{props?.length ?? 0} esperando</small></div>
            <Propostas itens={props ?? []} />
          </div>
          <p className="note">Cada mensagem usa o Claude (Opus 5.5) e custa poucos centavos de dólar. O agente lê Tarefas, Patrimônio, Vagas, Criação, Mentimeter e anotações; por enquanto só propõe mudanças em tarefas.</p>
        </div>
      </div>
    </>
  );
}
