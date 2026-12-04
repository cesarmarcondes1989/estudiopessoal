import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { FERRAMENTAS, type Contexto } from "@/lib/agente/ferramentas";
import { Roteiro } from "./tipos";
import { hojeSP } from "@/lib/tarefas";

// Roteirista: o Claude procura as fotos no Drive (pela descrição da IA, etiquetas, pessoas, datas e
// favoritas), pode consultar os outros módulos para números (km pedalados, patrimônio…) e devolve
// o roteiro pronto para o Remotion.

const MODELO = "claude-opus-5-5";
type Msg = Anthropic.Beta.BetaMessageParam;

const SISTEMA = `Você é o roteirista de filmes curtos do Estúdio Pessoal do César. A partir do pedido dele, você monta um vídeo com as fotos do Drive dele.

Como trabalhar:
1. Use buscar_fotos quantas vezes precisar (termos diferentes, períodos, pessoas, favoritas) até ter boas opções. Os termos buscam na descrição que a IA fez de cada foto, nas etiquetas, nas pessoas marcadas e no nome.
2. Se o pedido pedir números ou contexto (ex.: km pedalados, dias de viagem, conquistas), consulte os especialistas ver_* e use números reais. Nunca invente números.
3. Termine SEMPRE chamando montar_roteiro com o roteiro final.

Bom roteiro:
- Entre 10 e 30 fotos, contando uma história (normalmente em ordem cronológica), sem fotos quase iguais (mesmo momento, mesma cena) e priorizando as favoritas.
- Cenas de foto com 2,5 a 4 segundos. Use 1 a 3 cartões de título para separar capítulos (ex.: um por dia ou por lugar) e cartões de número só quando houver números reais.
- Legendas curtas (até ~6 palavras), em português, com emoção e sem clichê; nem toda foto precisa de legenda.
- Título forte e curto; subtítulo com período ou lugar; encerramento com uma frase afetiva curta.
- Escolha uma cor de destaque que combine com o tema (praia: turquesa; viagem de inverno: azul; amor: coral...).
- Se achar poucas fotos, faça um filme mais curto com o que tiver e diga isso no subtítulo apenas se fizer sentido.`;

const BuscaIn = z.object({
  busca: z.string().max(200).optional(), de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  pessoas: z.array(z.string().max(60)).max(10).optional(), so_favoritas: z.boolean().optional(), pasta: z.string().max(100).optional(),
});

export type ResultadoRoteiro = { roteiro: Roteiro; fotos: string[] };

export async function roteirizar(sb: SupabaseClient, pedido: string, formato: "vertical" | "horizontal", ajuste?: { roteiro: Roteiro; pedido: string }): Promise<ResultadoRoteiro> {
  const encontradas = new Set<string>();
  const ctx: Contexto = { supabase: sb, conversaId: null, origem: "chat" };
  const leitura = FERRAMENTAS.filter((f) => f.def.name.startsWith("ver_"));

  const buscar = async (input: unknown) => {
    const b = BuscaIn.parse(input ?? {});
    let q = sb.from("drive_arquivos").select("id,nome,descricao,tags,pessoas,tirada_em,criado_em,favorito,pasta_id").eq("status", "pronto").is("lixeira_em", null).like("mime", "image/%");
    if (b.busca?.trim()) q = q.textSearch("busca", b.busca.normalize("NFD").replace(/[̀-ͯ]/g, ""), { config: "portuguese", type: "websearch" });
    if (b.de) q = q.or(`tirada_em.gte.${b.de},and(tirada_em.is.null,criado_em.gte.${b.de})`);
    if (b.ate) q = q.or(`tirada_em.lte.${b.ate}T23:59:59,and(tirada_em.is.null,criado_em.lte.${b.ate}T23:59:59)`);
    if (b.pessoas?.length) q = q.overlaps("pessoas", b.pessoas);
    if (b.so_favoritas) q = q.eq("favorito", true);
    if (b.pasta) {
      const { data: ps } = await sb.from("drive_pastas").select("id").ilike("nome", `%${b.pasta.replace(/[%_,()]/g, " ")}%`).limit(20);
      q = q.in("pasta_id", (ps ?? []).map((p) => p.id).concat(["00000000-0000-0000-0000-000000000000"]));
    }
    const { data } = await q.order("tirada_em", { ascending: true, nullsFirst: false }).limit(80);
    (data ?? []).forEach((a) => encontradas.add(a.id));
    return { total: data?.length ?? 0, fotos: (data ?? []).map((a) => ({ id: a.id, data: (a.tirada_em ?? a.criado_em)?.slice(0, 16), favorita: a.favorito, pessoas: a.pessoas, etiquetas: a.tags?.slice(0, 8), descricao: a.descricao?.slice(0, 180) ?? a.nome })) };
  };

  const tools: Anthropic.Beta.BetaTool[] = [
    { name: "buscar_fotos", description: "Procura fotos no Drive. Todos os campos são opcionais e se somam. Devolve até 80 fotos em ordem cronológica, com id, data, se é favorita, pessoas, etiquetas e descrição.",
      input_schema: { type: "object", properties: {
        busca: { type: "string", description: "palavras (ex.: 'praia pôr do sol', 'San Andreas', 'Ana')" },
        de: { type: "string", description: "aaaa-mm-dd" }, ate: { type: "string", description: "aaaa-mm-dd" },
        pessoas: { type: "array", items: { type: "string" }, description: "nomes marcados em 'Quem aparece'" },
        so_favoritas: { type: "boolean" }, pasta: { type: "string", description: "parte do nome da pasta" } } } },
    { name: "montar_roteiro", description: "Entrega o roteiro final. Cenas: {tipo:'foto', arquivo_id, legenda?, segundos} | {tipo:'titulo', texto, sub?, segundos} | {tipo:'numero', valor, rotulo, segundos}.",
      input_schema: { type: "object", required: ["titulo", "cor", "cenas"], properties: {
        titulo: { type: "string" }, subtitulo: { type: "string" }, cor: { type: "string", description: "#rrggbb" }, encerramento: { type: "string" },
        cenas: { type: "array", items: { type: "object", required: ["tipo", "segundos"], properties: {
          tipo: { type: "string", enum: ["foto", "titulo", "numero"] }, arquivo_id: { type: "string" }, legenda: { type: "string" },
          texto: { type: "string" }, sub: { type: "string" }, valor: { type: "string" }, rotulo: { type: "string" }, segundos: { type: "number" } } } } } } },
    ...leitura.map((f) => f.def),
  ];

  const pedidoTxt = ajuste
    ? `Roteiro atual (formato ${formato}):\n${JSON.stringify(ajuste.roteiro)}\n\nO César pediu este ajuste: "${ajuste.pedido}". Refaça o roteiro aplicando o ajuste (pode buscar outras fotos).`
    : `Pedido do César: "${pedido}". Formato ${formato === "vertical" ? "vertical 9:16 (celular)" : "horizontal 16:9"}.`;
  const mensagens: Msg[] = [{ role: "user", content: pedidoTxt }];
  if (ajuste) ajuste.roteiro.cenas.forEach((c) => c.tipo === "foto" && encontradas.add(c.arquivo_id));

  const client = new Anthropic();
  for (let volta = 0; volta < 14; volta++) {
    const resp = await client.beta.messages.create({
      model: MODELO, max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort: "medium" },
      system: [{ type: "text", text: SISTEMA, cache_control: { type: "ephemeral" } }, { type: "text", text: `Hoje é ${hojeSP()}.` }],
      tools, messages: mensagens,
    });
    mensagens.push({ role: "assistant", content: resp.content });
    if (resp.stop_reason === "refusal") throw new Error("A IA não quis montar esse filme.");
    if (resp.stop_reason === "pause_turn") continue;
    const chamadas = resp.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (!chamadas.length) { mensagens.push({ role: "user", content: "Agora chame montar_roteiro com o roteiro final." }); continue; }
    const resultados: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const c of chamadas) {
      try {
        if (c.name === "montar_roteiro") {
          const r = Roteiro.parse(c.input);
          const fora = r.cenas.filter((x) => x.tipo === "foto" && !encontradas.has(x.arquivo_id));
          if (fora.length) throw new Error(`Use só ids que vieram de buscar_fotos (${fora.length} desconhecido(s)).`);
          return { roteiro: r, fotos: r.cenas.flatMap((x) => (x.tipo === "foto" ? [x.arquivo_id] : [])) };
        }
        const saida = c.name === "buscar_fotos" ? await buscar(c.input) : await leitura.find((f) => f.def.name === c.name)!.rodar(c.input, ctx);
        resultados.push({ type: "tool_result", tool_use_id: c.id, content: JSON.stringify(saida) });
      } catch (e) {
        resultados.push({ type: "tool_result", tool_use_id: c.id, is_error: true, content: (e as Error).message.slice(0, 800) });
      }
    }
    mensagens.push({ role: "user", content: resultados });
  }
  throw new Error("O roteiro ficou longo demais para montar. Tente um pedido mais específico.");
}
