import { NextResponse } from "next/server";
import { db } from "@/lib/estudio/supabase";
import { comoUsuario } from "@/lib/agente/escopo";
import { executarDiario } from "@/lib/agente/diario";
import { sincronizar } from "@/lib/atividades/strava";

export const maxDuration = 300;

// Rotina diária (Vercel Cron, ver vercel.json): para cada usuário com tarefas abertas,
// gera o briefing do dia e propõe solução para as tarefas paradas há mais de 2 dias.
// A Vercel chama com "Authorization: Bearer <CRON_SECRET>"; sem isso, nada roda.
export async function GET(req: Request) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return NextResponse.json({ erro: "Configure CRON_SECRET na Vercel." }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${segredo}`) return NextResponse.json({ erro: "não autorizado" }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ erro: "Configure ANTHROPIC_API_KEY na Vercel." }, { status: 503 });

  const admin = db();
  const { data, error } = await admin.from("tarefas").select("user_id").eq("concluida", false).limit(1000);
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  const usuarios = [...new Set((data ?? []).map((t) => t.user_id as string))];

  // Strava: traz os pedais do dia antes do briefing (não depende de ter tarefas)
  const { data: strava } = await admin.from("atv_strava_tokens").select("user_id");
  for (const s of strava ?? []) {
    try { await sincronizar(comoUsuario(admin, s.user_id), s.user_id, 40); } catch (e) { console.error("rotina strava:", s.user_id, e); }
  }

  const resultado: { usuario: string; ok: boolean; paradas?: number; erro?: string }[] = [];
  for (const uid of usuarios) {
    try {
      const r = await executarDiario(comoUsuario(admin, uid), "rotina");
      resultado.push({ usuario: uid.slice(0, 8), ok: true, paradas: r.paradas });
    } catch (e) {
      console.error("rotina:", uid, e);
      resultado.push({ usuario: uid.slice(0, 8), ok: false, erro: (e as Error).message.slice(0, 200) });
    }
  }
  return NextResponse.json({ usuarios: usuarios.length, resultado });
}
