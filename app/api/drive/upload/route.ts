import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { linkAssinado, r2Configurado } from "@/lib/drive/r2";
import { MAX_ARQUIVO, nomeSeguro } from "@/lib/drive/comum";

const Pedido = z.object({
  nome: z.string().trim().min(1).max(250),
  mime: z.string().max(150).default("application/octet-stream"),
  tamanho: z.number().int().min(0).max(MAX_ARQUIVO),
  pasta_id: z.string().uuid().nullable(),
  com_mini: z.boolean().default(false),
});

// POST → reserva o arquivo no índice e devolve links assinados para o navegador subir direto ao R2.
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  if (!r2Configurado()) return NextResponse.json({ erro: "O armazenamento (Cloudflare R2) ainda não foi configurado na Vercel." }, { status: 503 });
  const p = Pedido.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "pedido inválido" }, { status: 400 });
  const d = p.data;
  const id = crypto.randomUUID();
  const chave = `${user.id}/${id}/${nomeSeguro(d.nome)}`;
  const chave_mini = d.com_mini ? `${user.id}/${id}/mini.jpg` : null;
  const { error } = await supabase.from("drive_arquivos").insert({ id, nome: d.nome, mime: d.mime || "application/octet-stream", tamanho: d.tamanho, pasta_id: d.pasta_id, chave, chave_mini });
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });
  return NextResponse.json({
    id,
    url: await linkAssinado(chave, "PUT", 3600),
    url_mini: chave_mini ? await linkAssinado(chave_mini, "PUT", 3600) : null,
  });
}
