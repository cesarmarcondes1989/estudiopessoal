"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { linkAssinado } from "@/lib/drive/r2";
import { lerRefeicao } from "@/lib/saude/ia";
import { atualizarAmbiente, geocodificar } from "@/lib/saude/ambiente";

const pronto = () => revalidatePath("/saude");
const quandoOk = z.string().datetime({ offset: true }).optional();
const horaSP = (iso: string) => Number(new Date(iso).toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" })) % 24;

export async function registrarRefeicao(dados: unknown) {
  const d = z.object({ texto: z.string().trim().max(1000).optional(), arquivo_id: z.string().uuid().optional(), quando: quandoOk })
    .refine((x) => x.texto || x.arquivo_id, "Escreva o que comeu ou mande uma foto.").parse(dados);
  const supabase = await supabaseServer();
  const quando = d.quando ?? new Date().toISOString();
  let img: string | null = null;
  if (d.arquivo_id) {
    const { data: a } = await supabase.from("drive_arquivos").select("chave,chave_mini,mime").eq("id", d.arquivo_id).maybeSingle();
    if (a && a.mime.startsWith("image/")) img = await linkAssinado(a.chave_mini ?? a.chave, "GET", 600);
  }
  const l = await lerRefeicao(d.texto ?? null, img, horaSP(quando));
  const { data, error } = await supabase.from("saude_refeicoes")
    .insert({ quando, descricao: l.descricao, itens: l.itens, categorias: l.categorias, arquivo_id: d.arquivo_id ?? null }).select("id").single();
  if (error) throw new Error(error.message);
  pronto();
  return { id: data.id as number, ...l };
}

export async function registrarSintoma(dados: unknown) {
  const d = z.object({
    tipo: z.enum(["asma", "alergia", "nariz", "pele", "estomago", "outro"]),
    intensidade: z.number().int().min(1).max(5), usou_remedio: z.boolean(),
    notas: z.string().trim().max(1000).optional(), quando: quandoOk,
  }).parse(dados);
  const supabase = await supabaseServer();
  const { error } = await supabase.from("saude_sintomas").insert({ ...d, notas: d.notas || null, quando: d.quando ?? new Date().toISOString() });
  if (error) throw new Error(error.message);
  pronto();
}

export async function registrarRemedio(dados: unknown) {
  const d = z.object({ nome: z.string().trim().min(1).max(100), dose: z.string().trim().max(100).optional(), motivo: z.string().trim().max(200).optional(), quando: quandoOk }).parse(dados);
  const supabase = await supabaseServer();
  const { error } = await supabase.from("saude_remedios").insert({ nome: d.nome, dose: d.dose || null, motivo: d.motivo || null, quando: d.quando ?? new Date().toISOString() });
  if (error) throw new Error(error.message);
  pronto();
}

export async function apagarRegistro(tabela: "refeicoes" | "sintomas" | "remedios", id: number) {
  const t = z.enum(["refeicoes", "sintomas", "remedios"]).parse(tabela);
  const supabase = await supabaseServer();
  const { error } = await supabase.from(`saude_${t}`).delete().eq("id", z.number().int().parse(id));
  if (error) throw new Error(error.message);
  pronto();
}

/** Onde você está: pelo nome da cidade ou pela localização do celular. Já busca o clima e o ar. */
export async function definirLocal(dados: unknown) {
  const d = z.union([z.object({ cidade: z.string().trim().min(2).max(100) }), z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })]).parse(dados);
  let local: { cidade: string | null; lat: number; lng: number };
  if ("cidade" in d) {
    const g = await geocodificar(d.cidade);
    if (!g) throw new Error("Não achei essa cidade.");
    local = g;
  } else local = { cidade: `${d.lat.toFixed(2)}, ${d.lng.toFixed(2)}`, lat: d.lat, lng: d.lng };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("saude_config").upsert({ ...local, atualizado_em: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
  await atualizarAmbiente(supabase, local, 14).catch((e) => console.error("ambiente:", e));
  pronto();
  return local.cidade;
}

export async function salvarPerfilSaude(dados: unknown) {
  const d = z.object({
    remedios: z.array(z.object({ nome: z.string().trim().min(1).max(100), dose: z.string().trim().max(100).optional() })).max(20),
    fc_max: z.number().int().min(100).max(230).nullable(), fc_repouso: z.number().int().min(30).max(120).nullable(),
  }).parse(dados);
  const supabase = await supabaseServer();
  const { error } = await supabase.from("saude_config").upsert({ ...d, atualizado_em: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
  pronto();
}

/** Chave do Atalho do iPhone (Apple Saúde → Estúdio). Gerar de novo invalida a anterior. */
export async function gerarChaveAtalho() {
  const { novaChave, hashChave } = await import("@/lib/estudio/tokens");
  const supabase = await supabaseServer();
  await supabase.from("ep_tokens").delete().eq("escopo", "saude");
  const chave = novaChave();
  const { error } = await supabase.from("ep_tokens").insert({ nome: "Atalho do iPhone (Apple Saúde)", escopo: "saude", hash: await hashChave(chave) });
  if (error) return { ok: false as const, erro: error.message.includes("ep_tokens") ? "Rode a migração 0017_atalho_sono.sql no Supabase." : error.message };
  pronto();
  return { ok: true as const, chave };
}

export async function apagarChaveAtalho() {
  const supabase = await supabaseServer();
  await supabase.from("ep_tokens").delete().eq("escopo", "saude");
  pronto();
}
