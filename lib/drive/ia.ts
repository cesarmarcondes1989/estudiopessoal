import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { linkAssinado } from "./r2";

// O Claude olha cada foto (pela miniatura) ou documento (PDF) e devolve o que entendeu.
// Isso alimenta a busca. Nada é enviado de pastas com a IA desligada.

export const MODELO_DRIVE = "claude-haiku-5-5";
const LIMITE_PDF = 30 * 1024 * 1024;

const Leitura = z.object({
  descricao: z.string().max(2000),
  tags: z.array(z.string().max(40)).max(25),
  texto: z.string().max(20000).nullable(),
  doc_tipo: z.string().max(60).nullable(),
  vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

const PEDIDO = `Você indexa o Drive pessoal do César para a busca. Responda SÓ com JSON:
{"descricao": "1 a 3 frases em português do que é (cena, lugar, objetos, clima, atividade; num documento, o resumo com partes, valores e datas)",
 "tags": ["palavras-chave curtas em português, minúsculas: lugar, tipo de cena, objetos, cores, evento"],
 "texto": "texto legível importante (num documento, o texto principal; numa foto, só placas/textos visíveis) ou null",
 "doc_tipo": "se for documento: contrato, nota fiscal, recibo, apólice, boleto, RG, CNH, comprovante, extrato, laudo, outro; se for foto comum, null",
 "vencimento": "aaaa-mm-dd da próxima data de vencimento/validade/renovação, se houver; senão null"}
Não identifique pessoas pelo rosto nem tente adivinhar quem são; descreva só "uma mulher", "duas crianças" etc.`;

type Arquivo = { id: string; mime: string; chave: string; chave_mini: string | null; tamanho: number; nome: string };

export function iaSuporta(a: { mime: string; chave_mini?: string | null; tamanho: number }) {
  return (a.mime.startsWith("image/") && !!a.chave_mini) || (a.mime === "application/pdf" && a.tamanho <= LIMITE_PDF);
}

export async function analisarArquivo(sb: SupabaseClient, a: Arquivo) {
  if (!process.env.ANTHROPIC_API_KEY || !iaSuporta(a)) {
    await sb.from("drive_arquivos").update({ status_ia: "desligada" }).eq("id", a.id);
    return;
  }
  try {
    const ehPdf = a.mime === "application/pdf";
    const url = await linkAssinado(ehPdf ? a.chave : a.chave_mini!, "GET", 900);
    const bloco: Anthropic.ContentBlockParam = ehPdf
      ? { type: "document", source: { type: "url", url } }
      : { type: "image", source: { type: "url", url } };
    const resp = await new Anthropic().messages.create({
      model: MODELO_DRIVE,
      max_tokens: 4000,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: [bloco, { type: "text", text: `${PEDIDO}\nNome do arquivo: ${a.nome}` }] }],
    });
    if (resp.stop_reason === "refusal") throw new Error("a IA não quis descrever este arquivo");
    const raw = resp.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const l = Leitura.parse(JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)));
    const { error } = await sb.from("drive_arquivos").update({
      status_ia: "pronto", descricao: l.descricao, tags: [...new Set(l.tags.map((t) => t.toLowerCase().trim()).filter(Boolean))],
      texto: l.texto, doc_tipo: l.doc_tipo, vencimento: l.vencimento,
    }).eq("id", a.id);
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error("drive ia:", a.id, e);
    await sb.from("drive_arquivos").update({ status_ia: "erro" }).eq("id", a.id);
  }
}

// ── Busca inteligente: transforma a frase em termos e filtros ──
const Consulta = z.object({
  termos: z.string(),
  de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  tipo: z.enum(["foto", "video", "documento"]).nullable(),
});
export type Consulta = z.infer<typeof Consulta>;

export async function entenderBusca(q: string, hoje: string): Promise<Consulta> {
  const simples: Consulta = { termos: q, de: null, ate: null, tipo: null };
  if (!process.env.ANTHROPIC_API_KEY) return simples;
  try {
    const resp = await new Anthropic().messages.create({
      model: MODELO_DRIVE, max_tokens: 1000, output_config: { effort: "low" },
      system: `Hoje é ${hoje}. Transforme a busca do usuário num Drive pessoal em JSON: {"termos": palavras-chave em português para busca textual (sem datas nem palavras como "foto", "arquivo", "de", "meu"), "de": "aaaa-mm-dd" ou null, "ate": "aaaa-mm-dd" ou null, "tipo": "foto" | "video" | "documento" | null}. Responda só o JSON.`,
      messages: [{ role: "user", content: q }],
    });
    const raw = resp.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return Consulta.parse(JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)));
  } catch {
    return simples;
  }
}
