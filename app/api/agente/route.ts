import { NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { supabaseServer } from "@/lib/supabase/server";
import { paraTela, rodarAgente } from "@/lib/agente/supervisor";

export const maxDuration = 300; // o agente pode consultar vários módulos antes de responder

// POST { conversaId?, texto } → resposta do agente (a conversa fica salva)
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: "Configure ANTHROPIC_API_KEY na Vercel para usar o agente." }, { status: 503 });

  const { conversaId, texto } = await req.json().catch(() => ({}));
  if (typeof texto !== "string" || !texto.trim() || texto.length > 4000) return NextResponse.json({ erro: "mensagem inválida" }, { status: 400 });

  let id: string | null = typeof conversaId === "string" ? conversaId : null;
  let historico: Anthropic.Beta.BetaMessageParam[] = [];
  if (id) {
    const { data } = await supabase.from("ag_conversas").select("mensagens").eq("id", id).maybeSingle();
    if (!data) return NextResponse.json({ erro: "conversa não encontrada" }, { status: 404 });
    historico = data.mensagens as Anthropic.Beta.BetaMessageParam[];
  } else {
    const { data, error } = await supabase.from("ag_conversas").insert({ titulo: texto.trim().slice(0, 80) }).select("id").single();
    if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
    id = data.id as string;
  }

  try {
    const r = await rodarAgente([...historico, { role: "user", content: texto.trim() }], { supabase, conversaId: id, origem: "chat" });
    await supabase.from("ag_conversas").update({ mensagens: r.mensagens, atualizado_em: new Date().toISOString() }).eq("id", id);
    return NextResponse.json({ conversaId: id, falas: paraTela(r.mensagens) });
  } catch (e) {
    console.error("agente:", e);
    return NextResponse.json({ erro: "O agente não conseguiu responder agora. Tente de novo em instantes." }, { status: 502 });
  }
}
