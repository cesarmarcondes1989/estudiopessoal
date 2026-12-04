import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

// Recomendação do dia com o modelo mais barato (Haiku, esforço baixo). Só é gerada de novo quando
// o retrato dos dados muda; senão, devolve a que já está guardada.

const MODELO = "claude-haiku-5-5";
export const Recomendacao = z.object({
  manchete: z.string().min(1).max(160),
  dicas: z.array(z.object({ icone: z.string().max(8), texto: z.string().min(1).max(260) })).min(1).max(5),
});
export type Recomendacao = z.infer<typeof Recomendacao>;

const SISTEMA = `Você escreve o "Seu dia" da tela inicial do César: um resumo prático para ele se preparar e programar o dia, a partir dos dados de hoje (sono, asma, comida, ar, treino, tarefas). Ele tem asma.

Responda SÓ com JSON: {"manchete": "...", "dicas": [{"icone": "emoji", "texto": "..."}]}
- manchete: uma frase curta e direta sobre como está o dia dele (ex.: "Noite boa: dia para treinar forte." ou "Dormiu pouco e o ar está seco: pega leve hoje.").
- dicas: de 3 a 4, cada uma com uma ação concreta para hoje, no máximo 2 frases. Cubra o que for mais relevante entre: energia/sono, asma (crises recentes, ar seco, poluição, frio, comida que costuma piorar), treino (faça o previsto, adapte ou descanse, com o porquê), comida (se andou comendo mais fritura/açúcar/álcool/processados que o normal, diga isso sem sermão) e tarefas (atrasadas, o que priorizar).
- Use os números reais (horas de sono, nota, PM2,5, quantas vezes comeu fritura). Não invente dados que não estão no retrato; se um módulo está sem dados, ignore.
- Tom: amigo direto, caloroso, sem alarmismo e sem diagnóstico médico. Português do Brasil.`;

async function hash(obj: unknown) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(obj)));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}

export async function recomendacaoGuardada(sb: SupabaseClient, retrato: unknown) {
  const h = await hash(retrato);
  const { data, error } = await sb.from("ini_recomendacoes").select("hash,conteudo,criado_em").order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (error) return { tabela: false as const };
  return { tabela: true as const, atual: data?.hash === h, hash: h, conteudo: (data?.conteudo ?? null) as Recomendacao | null, criado_em: (data?.criado_em ?? null) as string | null };
}

export async function gerarRecomendacao(sb: SupabaseClient, retrato: unknown): Promise<Recomendacao> {
  const h = await hash(retrato);
  const resp = await new Anthropic().messages.create({
    model: MODELO, max_tokens: 1200, output_config: { effort: "low" },
    system: SISTEMA,
    messages: [{ role: "user", content: `Retrato de agora:\n${JSON.stringify(retrato)}` }],
  });
  const txt = resp.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const json = txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1);
  const rec = Recomendacao.parse(JSON.parse(json));
  await sb.from("ini_recomendacoes").insert({ hash: h, conteudo: rec });
  // guarda só as últimas 30
  const { data: velhas } = await sb.from("ini_recomendacoes").select("id").order("criado_em", { ascending: false }).range(30, 200);
  if (velhas?.length) await sb.from("ini_recomendacoes").delete().in("id", velhas.map((v) => v.id));
  return rec;
}
