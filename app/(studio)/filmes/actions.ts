"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { linkAssinado } from "@/lib/drive/r2";
import { roteirizar } from "@/lib/filmes/roteirista";
import { Roteiro } from "@/lib/filmes/tipos";

const pronto = () => revalidatePath("/filmes");
const uuid = z.string().uuid();

/** Links (miniaturas de 1600 px em JPEG) para as fotos do roteiro: valem 3 horas. */
export async function linksDasFotos(ids: string[]) {
  const supabase = await supabaseServer();
  const unicos = [...new Set(ids)].filter((x) => uuid.safeParse(x).success).slice(0, 80);
  if (!unicos.length) return {};
  const { data } = await supabase.from("drive_arquivos").select("id,chave,chave_mini,mime").in("id", unicos);
  const out: Record<string, string> = {};
  await Promise.all((data ?? []).map(async (a) => {
    const chave = a.chave_mini ?? (/^image\/(jpeg|png|webp|gif)$/.test(a.mime) ? a.chave : null);
    if (chave) out[a.id] = await linkAssinado(chave, "GET", 3 * 3600, { tipo: a.chave_mini ? "image/jpeg" : a.mime });
  }));
  return out;
}

export async function criarFilme(dados: unknown) {
  const d = z.object({ pedido: z.string().trim().min(3).max(600), formato: z.enum(["vertical", "horizontal"]) }).parse(dados);
  const supabase = await supabaseServer();
  const { data: p, error } = await supabase.from("filme_projetos").insert({ pedido: d.pedido, formato: d.formato }).select("id").single();
  if (error) return { ok: false as const, erro: error.message.includes("filme_projetos") ? "Rode a migração 0015_filmes.sql no Supabase." : error.message };
  try {
    const { roteiro } = await roteirizar(supabase, d.pedido, d.formato);
    await supabase.from("filme_projetos").update({ roteiro, status: "pronto", erro: null, atualizado_em: new Date().toISOString() }).eq("id", p.id);
    pronto();
    return { ok: true as const, id: p.id as string };
  } catch (e) {
    const erro = (e as Error).message.slice(0, 500);
    await supabase.from("filme_projetos").update({ status: "erro", erro, atualizado_em: new Date().toISOString() }).eq("id", p.id);
    pronto();
    return { ok: false as const, erro };
  }
}

/** Pede à IA um ajuste no roteiro ("mais curto", "tira as fotos de comida", "começa pela praia"). */
export async function ajustarFilme(id: string, pedido: string) {
  const supabase = await supabaseServer();
  const { data: f } = await supabase.from("filme_projetos").select("pedido,formato,roteiro").eq("id", uuid.parse(id)).maybeSingle();
  if (!f?.roteiro) return { ok: false as const, erro: "Filme não encontrado." };
  try {
    const { roteiro } = await roteirizar(supabase, f.pedido, f.formato, { roteiro: Roteiro.parse(f.roteiro), pedido: z.string().trim().min(2).max(400).parse(pedido) });
    await supabase.from("filme_projetos").update({ roteiro, arquivo_id: null, atualizado_em: new Date().toISOString() }).eq("id", id);
    pronto();
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, erro: (e as Error).message.slice(0, 500) };
  }
}

/** Edição à mão (tirar cena, mudar legenda/título/cor/duração). */
export async function salvarRoteiro(id: string, roteiro: unknown) {
  const r = Roteiro.parse(roteiro);
  const supabase = await supabaseServer();
  const { error } = await supabase.from("filme_projetos").update({ roteiro: r, arquivo_id: null, atualizado_em: new Date().toISOString() }).eq("id", uuid.parse(id));
  if (error) throw new Error(error.message);
  pronto();
}

export async function guardarMp4(id: string, arquivoId: string) {
  const supabase = await supabaseServer();
  const { error } = await supabase.from("filme_projetos").update({ arquivo_id: uuid.parse(arquivoId), atualizado_em: new Date().toISOString() }).eq("id", uuid.parse(id));
  if (error) throw new Error(error.message);
  pronto();
}

export async function apagarFilme(id: string) {
  const supabase = await supabaseServer();
  await supabase.from("filme_projetos").delete().eq("id", uuid.parse(id));
  pronto();
}
