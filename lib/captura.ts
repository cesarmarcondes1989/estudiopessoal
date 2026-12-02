import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { DESTINOS, type Destino } from "./modules";

// O que a captura entende de uma frase solta.
export const Entendimento = z.object({
  titulo: z.string(),
  notas: z.string().nullable().optional(), // detalhes que não cabem no título
  destino: z.enum(DESTINOS),
  tipo: z.string(),
  eh_tarefa: z.boolean(),
  prazo: z.string().nullable(),       // yyyy-mm-dd
  hora: z.string().nullable(),        // HH:MM
  valor: z.number().nullable(),       // em reais
  prioridade: z.union([z.literal(0), z.literal(1)]),
});
export type Entendimento = z.infer<typeof Entendimento>;

const hojeISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

// ── Regras simples: usadas sem ANTHROPIC_API_KEY ou se o Claude falhar ──
const REGRAS: [RegExp, Destino, string][] = [
  [/aport|invest|resgat|saldo|tesouro|\bxp\b|btg|dividend/i, "Patrimônio", "Lançamento na conta"],
  [/vaga|recrutador|entrevista|candidat|proposta|curr[ií]culo|\bcv\b|linkedin/i, "Vagas", "Ação na candidatura"],
  [/workshop|apresenta|pergunta|enquete/i, "Mentimeter", "Rascunho de apresentação"],
  [/v[ií]deo|epis[oó]dio|roteiro/i, "Vídeos", "Ideia de vídeo"],
  [/imagem|foto|capa|logo/i, "Imagens", "Ideia de imagem"],
  [/\b3d\b|\.glb/i, "Modelos 3D", "Pedido 3D"],
  [/pdf|comprimir/i, "PDF", "Arquivo para processar"],
];
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export function entenderPorRegras(texto: string): Entendimento {
  const r = REGRAS.find(([re]) => re.test(texto));
  const hoje = new Date(hojeISO() + "T12:00:00");
  let prazo: string | null = null;
  if (/hoje/i.test(texto)) prazo = hojeISO();
  else if (/amanh/i.test(texto)) { const d = new Date(hoje); d.setDate(d.getDate() + 1); prazo = d.toISOString().slice(0, 10); }
  else {
    const i = DIAS.findIndex((d) => new RegExp(d.replace("ç", "[cç]").replace("á", "[aá]"), "i").test(texto));
    if (i >= 0) { const d = new Date(hoje); d.setDate(d.getDate() + ((i - d.getDay() + 7) % 7 || 7)); prazo = d.toISOString().slice(0, 10); }
  }
  const h = texto.match(/(\d{1,2})h(\d{2})?/);
  const v = texto.match(/R\$\s?([\d.]+(?:,\d+)?)/i);
  return {
    notas: null,
    titulo: texto.replace(/,?\s*(urgente|importante)/i, "").replace(/^\p{L}/u, (c) => c.toUpperCase()),
    destino: r ? r[1] : "Tarefas",
    tipo: r ? r[2] : "Tarefa",
    eh_tarefa: !r || /ligar|mandar|enviar|preparar|renovar|pagar|revisar|marcar|comprar|agendar/i.test(texto),
    prazo,
    hora: h ? `${h[1].padStart(2, "0")}:${h[2] ?? "00"}` : null,
    valor: v ? Number(v[1].replace(/\./g, "").replace(",", ".")) : null,
    prioridade: /urgente|importante|prioridade/i.test(texto) ? 1 : 0,
  };
}

// ── Claude: entende frases bem mais soltas ──
export async function entender(texto: string): Promise<Entendimento & { via: "claude" | "regras" }> {
  if (!process.env.ANTHROPIC_API_KEY) return { ...entenderPorRegras(texto), via: "regras" };
  try {
    const client = new Anthropic();
    const msg = await client.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 400,
      system:
        `Você organiza anotações do César no app Estúdio Pessoal. Hoje é ${hojeISO()} (America/Sao_Paulo). ` +
        `Classifique a frase e responda SÓ com JSON: {"titulo": frase limpa e curta, "notas": detalhes úteis que não cabem no título (contexto, nomes, passos) ou null, "destino": um de ${JSON.stringify(DESTINOS)}, ` +
        `"tipo": descrição curta do que é, "eh_tarefa": true se exige uma ação dele, "prazo": "yyyy-mm-dd" ou null, ` +
        `"prazo" é a data para finalizar ("até sexta" = a próxima sexta). "hora": "HH:MM" ou null, "valor": número em reais ou null, "prioridade": 1 se urgente/importante senão 0}. ` +
        `Patrimônio = aportes, saldos, investimentos. Vagas = candidaturas, recrutadores, entrevistas. Tarefas = o resto.`,
      messages: [{ role: "user", content: texto }],
    });
    const raw = msg.content.map((c) => (c.type === "text" ? c.text : "")).join("");
    const json = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    return { ...Entendimento.parse(json), via: "claude" };
  } catch {
    return { ...entenderPorRegras(texto), via: "regras" };
  }
}
