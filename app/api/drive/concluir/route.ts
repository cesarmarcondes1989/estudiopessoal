import { NextResponse, after } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { tamanhoObjeto } from "@/lib/drive/r2";
import { analisarArquivo, iaSuporta } from "@/lib/drive/ia";
import { db } from "@/lib/estudio/supabase";
import { clienteParaDepois } from "@/lib/agente/escopo";
import { preencherLugar } from "@/lib/drive/lugar";

export const maxDuration = 120; // a análise da IA roda depois da resposta, dentro deste tempo

const Pedido = z.object({
  id: z.string().uuid(),
  largura: z.number().int().positive().nullable().optional(),
  altura: z.number().int().positive().nullable().optional(),
  tirada_em: z.string().datetime({ offset: true }).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

// POST → o navegador terminou de subir: confere no R2, marca como pronto e manda para a IA.
export async function POST(req: Request) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  const p = Pedido.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: "pedido inválido" }, { status: 400 });
  const { id, ...meta } = p.data;

  const { data: a } = await supabase.from("drive_arquivos").select("id,nome,mime,chave,chave_mini,tamanho,pasta_id").eq("id", id).maybeSingle();
  if (!a) return NextResponse.json({ erro: "arquivo não encontrado" }, { status: 404 });
  const tam = await tamanhoObjeto(a.chave);
  if (tam == null) return NextResponse.json({ erro: "o arquivo não chegou ao armazenamento" }, { status: 409 });
  const mini = a.chave_mini && (await tamanhoObjeto(a.chave_mini)) != null ? a.chave_mini : null;

  let iaLigada = true;
  if (a.pasta_id) {
    const { data: pasta } = await supabase.from("drive_pastas").select("ia_ativa").eq("id", a.pasta_id).maybeSingle();
    iaLigada = pasta?.ia_ativa !== false;
  }
  const vaiPraIa = iaLigada && iaSuporta({ mime: a.mime, chave_mini: mini, tamanho: tam });
  const { error } = await supabase.from("drive_arquivos").update({
    status: "pronto", tamanho: tam, chave_mini: mini, ...meta, status_ia: vaiPraIa ? "pendente" : "desligada",
  }).eq("id", id);
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });

  // depois da resposta, sem depender da sessão: chave do servidor, presa ao usuário
  if (vaiPraIa || (meta.lat != null && meta.lng != null)) after(async () => {
    const sb = clienteParaDepois(supabase, user.id, db);
    if (meta.lat != null && meta.lng != null) await preencherLugar(sb, { id, lat: meta.lat, lng: meta.lng }).catch((e) => console.error("lugar:", e));
    if (vaiPraIa) await analisarArquivo(sb, { ...a, chave_mini: mini, tamanho: tam });
  });
  return NextResponse.json({ ok: true, ia: vaiPraIa });
}
