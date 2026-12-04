import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { CATEGORIAS } from "./comum";

// O Claude lê a refeição (texto e/ou foto do prato) e separa os itens com as categorias que importam.
const MODELO = "claude-haiku-5-5";
const chaves = Object.keys(CATEGORIAS);

const Leitura = z.object({
  descricao: z.string().min(1).max(500),
  itens: z.array(z.object({ nome: z.string().min(1).max(80), categorias: z.array(z.string()) })).max(30),
});
export type LeituraRefeicao = { descricao: string; itens: { nome: string; categorias: string[] }[]; categorias: string[] };

export async function lerRefeicao(texto: string | null, imagemUrl: string | null, hora: number): Promise<LeituraRefeicao> {
  const base = (t: string): LeituraRefeicao => ({ descricao: t, itens: [], categorias: hora >= 22 || hora < 4 ? ["noite_tarde"] : [] });
  if (!process.env.ANTHROPIC_API_KEY) return base(texto ?? "Refeição (foto)");
  const conteudo: Anthropic.ContentBlockParam[] = [];
  if (imagemUrl) conteudo.push({ type: "image", source: { type: "url", url: imagemUrl } });
  conteudo.push({ type: "text", text:
    `Diário alimentar do César (ele tem asma e quer achar gatilhos). ${texto ? `Ele escreveu: "${texto}". ` : ""}${imagemUrl ? "A foto é do prato/da bebida. " : ""}` +
    `Responda SÓ com JSON: {"descricao": "frase curta do que foi a refeição", "itens": [{"nome": "alimento", "categorias": [...]}]}. ` +
    `Use em "categorias" apenas estas chaves, quando se aplicarem (provável, não só certo): ${chaves.join(", ")}. ` +
    `Pense em ingredientes escondidos: pão/massa/empanado = gluten; molhos cremosos/queijo/manteiga = laticinio; vinho/embutidos/frutas secas = sulfitos; refrigerante/salgadinho = corantes_aditivos. ` +
    `"refeicao_pesada" se for muita comida ou muito gordurosa. Não invente itens que não aparecem.` });
  try {
    const resp = await new Anthropic().messages.create({ model: MODELO, max_tokens: 2000, output_config: { effort: "low" }, messages: [{ role: "user", content: conteudo }] });
    if (resp.stop_reason === "refusal") return base(texto ?? "Refeição (foto)");
    const raw = resp.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const l = Leitura.parse(JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)));
    const itens = l.itens.map((i) => ({ nome: i.nome, categorias: [...new Set(i.categorias.filter((c) => chaves.includes(c)))] }));
    const cats = new Set(itens.flatMap((i) => i.categorias));
    if (hora >= 22 || hora < 4) cats.add("noite_tarde");
    return { descricao: texto?.trim() || l.descricao, itens, categorias: [...cats] };
  } catch (e) {
    console.error("saude ia:", e);
    return base(texto ?? "Refeição (foto)");
  }
}
