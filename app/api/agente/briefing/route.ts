import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { PEDIDO_BRIEFING, rodarAgente } from "@/lib/agente/supervisor";
import { hojeSP } from "@/lib/tarefas";

export const maxDuration = 300;

// POST → gera (ou refaz) o briefing de hoje
export async function POST() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: "Configure ANTHROPIC_API_KEY na Vercel para usar o agente." }, { status: 503 });
  try {
    const r = await rodarAgente([{ role: "user", content: PEDIDO_BRIEFING }], { supabase, conversaId: null, origem: "briefing" });
    const { error } = await supabase.from("ag_briefings").upsert({ dia: hojeSP(), texto: r.texto, criado_em: new Date().toISOString() }, { onConflict: "user_id,dia" });
    if (error) throw new Error(error.message);
    return NextResponse.json({ texto: r.texto });
  } catch (e) {
    console.error("briefing:", e);
    return NextResponse.json({ erro: "Não consegui montar o briefing agora. Tente de novo em instantes." }, { status: 502 });
  }
}
