import { NextResponse } from "next/server";
import { entender } from "@/lib/captura";
import { supabaseServer } from "@/lib/supabase/server";

// POST { texto } -> o que o Studio entendeu (ainda não grava nada)
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  const { texto } = await req.json().catch(() => ({ texto: "" }));
  if (typeof texto !== "string" || !texto.trim() || texto.length > 1000)
    return NextResponse.json({ erro: "texto inválido" }, { status: 400 });
  return NextResponse.json(await entender(texto.trim()));
}
