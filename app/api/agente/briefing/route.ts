import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { executarDiario } from "@/lib/agente/diario";

export const maxDuration = 300;

// POST → gera (ou refaz) o briefing de hoje, com propostas para as tarefas paradas
export async function POST() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: "Configure ANTHROPIC_API_KEY na Vercel para usar o agente." }, { status: 503 });
  try {
    const r = await executarDiario(supabase, "briefing");
    return NextResponse.json({ texto: r.texto });
  } catch (e) {
    console.error("briefing:", e);
    return NextResponse.json({ erro: "Não consegui montar o briefing agora. Tente de novo em instantes." }, { status: 502 });
  }
}
