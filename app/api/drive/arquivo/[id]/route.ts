import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { linkAssinado } from "@/lib/drive/r2";

// GET /api/drive/arquivo/<id>[?mini=1][&baixar=1] → redireciona para um link assinado de 10 minutos.
// Quem não é dono não acha o arquivo (RLS).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = new URL(req.url);
  const supabase = await supabaseServer();
  const { data: a } = await supabase.from("drive_arquivos").select("nome,mime,chave,chave_mini").eq("id", id).maybeSingle();
  if (!a) return new NextResponse("não encontrado", { status: 404 });
  const mini = u.searchParams.has("mini") && a.chave_mini;
  const url = await linkAssinado(mini ? a.chave_mini! : a.chave, "GET", 600, {
    baixarComo: u.searchParams.has("baixar") ? a.nome : undefined,
    tipo: mini ? "image/jpeg" : a.mime,
  });
  return NextResponse.redirect(url, { status: 302, headers: { "cache-control": "private, max-age=300" } });
}
