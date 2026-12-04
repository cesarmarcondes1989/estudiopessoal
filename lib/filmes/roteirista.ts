import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { FERRAMENTAS, type Contexto } from "@/lib/agente/ferramentas";
import { Roteiro } from "./tipos";
import { hojeSP } from "@/lib/tarefas";
import { normalizar } from "./rota";

// Roteirista: o Claude procura as fotos no Drive (pela descrição da IA, etiquetas, pessoas, datas e
// favoritas), pode consultar os outros módulos para números (km pedalados, patrimônio…) e devolve
// o roteiro pronto para o Remotion.

const MODELO = "claude-opus-5-5";
type Msg = Anthropic.Beta.BetaMessageParam;

const SISTEMA = `Você é o roteirista de filmes curtos do Estúdio Pessoal do César. A partir do pedido dele, você monta um vídeo com as fotos do Drive dele.

Como trabalhar:
1. Use buscar_fotos quantas vezes precisar (termos diferentes, períodos, pessoas, favoritas) até ter boas opções. Os termos buscam na descrição que a IA fez de cada foto, nas etiquetas, nas pessoas marcadas, no nome e no lugar onde a foto foi tirada (bairro, cidade, estado, país, vindo do GPS). Use o lugar para separar capítulos de uma viagem e nas legendas.
2. Atividades do Strava (pedais, corridas): use buscar_atividades com o período. Você pode pôr um pedal como cena própria ({tipo:'pedal', atividade_id}), que mostra o traçado da rota se desenhando com km, subida, tempo e FC — ótimo para viagens, provas e retrospectivas de treino. Combine com as fotos do mesmo dia quando houver. Os totais de buscar_atividades servem para cartões de número (km no ano, metros de subida...).
3. Para outros números ou contexto (patrimônio, saúde, tarefas), consulte os especialistas ver_*. Nunca invente números.
4. Termine SEMPRE chamando montar_roteiro com o roteiro final.

Bom roteiro:
- Entre 10 e 30 fotos (ou, num filme de treino, até 12 pedais intercalados com números), contando uma história (normalmente em ordem cronológica), sem fotos quase iguais (mesmo momento, mesma cena) e priorizando as favoritas.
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
    const comLugar = !(await sb.from("drive_arquivos").select("lugar").limit(1)).error; // coluna da migração 0016
    let q = sb.from("drive_arquivos").select(`id,nome,descricao,tags,pessoas,tirada_em,criado_em,favorito,pasta_id${comLugar ? ",lugar" : ""}`).eq("status", "pronto").is("lixeira_em", null).like("mime", "image/%");
    if (b.busca?.trim()) q = q.textSearch("busca", b.busca.normalize("NFD").replace(/[̀-ͯ]/g, ""), { config: "portuguese", type: "websearch" });
    if (b.de) q = q.or(`tirada_em.gte.${b.de},and(tirada_em.is.null,criado_em.gte.${b.de})`);
    if (b.ate) q = q.or(`tirada_em.lte.${b.ate}T23:59:59,and(tirada_em.is.null,criado_em.lte.${b.ate}T23:59:59)`);
    if (b.pessoas?.length) q = q.overlaps("pessoas", b.pessoas);
    if (b.so_favoritas) q = q.eq("favorito", true);
    if (b.pasta) {
      const { data: ps } = await sb.from("drive_pastas").select("id").ilike("nome", `%${b.pasta.replace(/[%_,()]/g, " ")}%`).limit(20);
      q = q.in("pasta_id", (ps ?? []).map((p) => p.id).concat(["00000000-0000-0000-0000-000000000000"]));
    }
    const { data: bruto } = await q.order("tirada_em", { ascending: true, nullsFirst: false }).limit(80);
    const data = bruto as unknown as { id: string; nome: string; descricao: string | null; tags: string[] | null; pessoas: string[] | null; tirada_em: string | null; criado_em: string; favorito: boolean; lugar?: string | null }[] | null;
    (data ?? []).forEach((a) => encontradas.add(a.id));
    return { total: data?.length ?? 0, fotos: (data ?? []).map((a) => ({ id: a.id, data: (a.tirada_em ?? a.criado_em)?.slice(0, 16), favorita: a.favorito, lugar: a.lugar || undefined, pessoas: a.pessoas, etiquetas: a.tags?.slice(0, 8), descricao: a.descricao?.slice(0, 180) ?? a.nome })) };
  };

  const atividades = new Set<number>();
  const buscarAtividades = async (input: unknown) => {
    const b = z.object({ de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), busca: z.string().max(100).optional(), ordem: z.enum(["data", "distancia", "subida"]).optional() }).parse(input ?? {});
    let q = sb.from("atv_atividades").select("id,nome,tipo,inicio,distancia_m,tempo_mov_s,elevacao_m,fc_media,polyline");
    if (b.de) q = q.gte("inicio", b.de);
    if (b.ate) q = q.lte("inicio", `${b.ate}T23:59:59`);
    if (b.busca?.trim()) q = q.ilike("nome", `%${b.busca.replace(/[%_]/g, " ").trim()}%`);
    const { data, error } = await q.order("inicio", { ascending: true }).limit(3000);
    if (error) return { aviso: "Atividades (Strava) ainda não conectadas." };
    const l = data ?? [];
    const km = (m: unknown) => Math.round(Number(m) / 100) / 10;
    const top = b.ordem === "distancia" || b.ordem === "subida"
      ? [...l].sort((a, c) => (b.ordem === "subida" ? Number(c.elevacao_m) - Number(a.elevacao_m) : Number(c.distancia_m) - Number(a.distancia_m))).slice(0, 60)
      : l.slice(-60);
    top.forEach((a) => atividades.add(Number(a.id)));
    return {
      totais: { atividades: l.length, km: Math.round(l.reduce((t, a) => t + Number(a.distancia_m), 0) / 1000), subida_m: Math.round(l.reduce((t, a) => t + Number(a.elevacao_m), 0)), horas: Math.round(l.reduce((t, a) => t + a.tempo_mov_s, 0) / 3600),
        maior_km: l.length ? Math.max(...l.map((a) => km(a.distancia_m))) : 0, dias_ativos: new Set(l.map((a) => a.inicio.slice(0, 10))).size },
      atividades: top.map((a) => ({ id: Number(a.id), nome: a.nome, tipo: a.tipo, data: a.inicio.slice(0, 16), km: km(a.distancia_m), subida_m: Math.round(Number(a.elevacao_m)), minutos: Math.round(a.tempo_mov_s / 60), fc_media: a.fc_media == null ? null : Math.round(Number(a.fc_media)), tem_mapa: !!a.polyline })),
    };
  };
  // completa as cenas de pedal com os dados reais e o traçado
  const completarPedais = async (cenas: { tipo?: string; atividade_id?: number }[]) => {
    const ids = cenas.filter((c) => c.tipo === "pedal").map((c) => Number(c.atividade_id));
    if (!ids.length) return cenas;
    const fora = ids.filter((id) => !atividades.has(id));
    if (fora.length) throw new Error(`Use só ids que vieram de buscar_atividades (${fora.length} desconhecido(s)).`);
    const { data } = await sb.from("atv_atividades").select("id,nome,inicio,distancia_m,tempo_mov_s,elevacao_m,fc_media,polyline").in("id", ids);
    const por = new Map((data ?? []).map((a) => [Number(a.id), a]));
    return cenas.map((c) => {
      if (c.tipo !== "pedal") return c;
      const a = por.get(Number(c.atividade_id));
      if (!a) throw new Error(`Atividade ${c.atividade_id} não encontrada.`);
      const h = Math.floor(a.tempo_mov_s / 3600), m = Math.round((a.tempo_mov_s % 3600) / 60);
      return { ...c, nome: a.nome.slice(0, 200), data: new Date(a.inicio).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Sao_Paulo" }),
        km: Math.round(Number(a.distancia_m) / 100) / 10, elevacao: Math.round(Number(a.elevacao_m)), tempo: h ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`,
        fc: a.fc_media == null ? null : Math.round(Number(a.fc_media)), pontos: normalizar(a.polyline) };
    });
  };

  const tools: Anthropic.Beta.BetaTool[] = [
    { name: "buscar_atividades", description: "Atividades do Strava (pedais etc.) num período: totais (km, subida, horas, maior pedal, dias ativos) e a lista (até 60) com id, nome, data, km, subida, minutos, FC média e se tem mapa. 'ordem' = distancia ou subida traz os maiores primeiro.",
      input_schema: { type: "object", properties: { de: { type: "string", description: "aaaa-mm-dd" }, ate: { type: "string", description: "aaaa-mm-dd" }, busca: { type: "string", description: "parte do nome da atividade" }, ordem: { type: "string", enum: ["data", "distancia", "subida"] } } } },
    { name: "buscar_fotos", description: "Procura fotos no Drive. Todos os campos são opcionais e se somam. Devolve até 80 fotos em ordem cronológica, com id, data, se é favorita, pessoas, etiquetas e descrição.",
      input_schema: { type: "object", properties: {
        busca: { type: "string", description: "palavras (ex.: 'praia pôr do sol', 'San Andreas', 'Ana')" },
        de: { type: "string", description: "aaaa-mm-dd" }, ate: { type: "string", description: "aaaa-mm-dd" },
        pessoas: { type: "array", items: { type: "string" }, description: "nomes marcados em 'Quem aparece'" },
        so_favoritas: { type: "boolean" }, pasta: { type: "string", description: "parte do nome da pasta" } } } },
    { name: "montar_roteiro", description: "Entrega o roteiro final. Cenas: {tipo:'foto', arquivo_id, legenda?, segundos} | {tipo:'titulo', texto, sub?, segundos} | {tipo:'numero', valor, rotulo, segundos} | {tipo:'pedal', atividade_id, legenda?, segundos (4 a 6)}.",
      input_schema: { type: "object", required: ["titulo", "cor", "cenas"], properties: {
        titulo: { type: "string" }, subtitulo: { type: "string" }, cor: { type: "string", description: "#rrggbb" }, encerramento: { type: "string" },
        cenas: { type: "array", items: { type: "object", required: ["tipo", "segundos"], properties: {
          tipo: { type: "string", enum: ["foto", "titulo", "numero", "pedal"] }, arquivo_id: { type: "string" }, atividade_id: { type: "integer" }, legenda: { type: "string" },
          texto: { type: "string" }, sub: { type: "string" }, valor: { type: "string" }, rotulo: { type: "string" }, segundos: { type: "number" } } } } } } },
    ...leitura.map((f) => f.def),
  ];

  const pedidoTxt = ajuste
    ? `Roteiro atual (formato ${formato}):\n${JSON.stringify(ajuste.roteiro)}\n\nO César pediu este ajuste: "${ajuste.pedido}". Refaça o roteiro aplicando o ajuste (pode buscar outras fotos).`
    : `Pedido do César: "${pedido}". Formato ${formato === "vertical" ? "vertical 9:16 (celular)" : "horizontal 16:9"}.`;
  const mensagens: Msg[] = [{ role: "user", content: pedidoTxt }];
  if (ajuste) ajuste.roteiro.cenas.forEach((c) => { if (c.tipo === "foto") encontradas.add(c.arquivo_id); if (c.tipo === "pedal") atividades.add(c.atividade_id); });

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
          const entrada = c.input as { cenas?: { tipo?: string; atividade_id?: number }[] };
          const r = Roteiro.parse({ ...entrada, cenas: await completarPedais(entrada.cenas ?? []) });
          const fora = r.cenas.filter((x) => x.tipo === "foto" && !encontradas.has(x.arquivo_id));
          if (fora.length) throw new Error(`Use só ids que vieram de buscar_fotos (${fora.length} desconhecido(s)).`);
          return { roteiro: r, fotos: r.cenas.flatMap((x) => (x.tipo === "foto" ? [x.arquivo_id] : [])) };
        }
        const saida = c.name === "buscar_fotos" ? await buscar(c.input) : c.name === "buscar_atividades" ? await buscarAtividades(c.input) : await leitura.find((f) => f.def.name === c.name)!.rodar(c.input, ctx);
        resultados.push({ type: "tool_result", tool_use_id: c.id, content: JSON.stringify(saida) });
      } catch (e) {
        resultados.push({ type: "tool_result", tool_use_id: c.id, is_error: true, content: (e as Error).message.slice(0, 800) });
      }
    }
    mensagens.push({ role: "user", content: resultados });
  }
  throw new Error("O roteiro ficou longo demais para montar. Tente um pedido mais específico.");
}
