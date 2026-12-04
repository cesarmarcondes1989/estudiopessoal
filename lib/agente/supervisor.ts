import Anthropic from "@anthropic-ai/sdk";
import { FERRAMENTAS, type Contexto } from "./ferramentas";
import { hojeSP } from "@/lib/tarefas";

// Agente supervisor: o Claude conversa com o César, consulta os especialistas de cada módulo
// (ferramentas ver_*) e transforma sugestões em propostas (propor_*), que só valem depois de aprovadas.

export const MODELO = "claude-opus-5-5";
type Msg = Anthropic.Beta.BetaMessageParam;

const SISTEMA = `Você é o agente supervisor do Estúdio Pessoal, o app onde o César organiza patrimônio, tarefas, busca de emprego (Vagas), apresentações (Mentimeter), criação com IA (vídeos, imagens, 3D) um Drive com fotos e documentos, Filmes (vídeos montados com as fotos do Drive e os pedais do Strava), Saúde (ele tem asma: refeições, crises, remédios, ar e sono do Apple Watch com fases) e Atividades (pedais do Strava com FC, zonas, forma e plano de treino). Os módulos se conversam: cruze treino com asma, treino com agenda e tarefas, saúde com rotina.

Seu trabalho:
- Responder perguntas sobre qualquer módulo consultando os dados antes de afirmar algo. Cada ferramenta ver_* é o especialista de um módulo; chame as que forem relevantes (várias de uma vez, se precisar).
- Cruzar módulos: um prazo de vaga que vira tarefa, uma meta de patrimônio que pede uma ação, uma tarefa atrasada que já foi feita.
- Transformar sugestões concretas em propostas com propor_criar_tarefa, propor_atualizar_tarefa ou propor_concluir_tarefa. Você nunca altera nada diretamente: o César aprova ou recusa cada proposta na tela. Antes de propor, confira em ver_tarefas para não duplicar e para usar o id certo.
- Ao propor tarefas, capriche: título começando por verbo, detalhamento útil (contexto e o que significa estar pronto), data para finalizar realista e um checklist curto quando a tarefa tiver etapas.

Como escrever:
- Português do Brasil, direto e caloroso, sem jargão. Valores em reais no formato R$ 1.234,56 ou R$ 1,2 mi.
- Texto simples, sem markdown pesado: parágrafos curtos e listas com "- " quando ajudar. Sem tabelas, sem títulos com #.
- Seja breve: responda o que foi perguntado. Se criou propostas, diga em uma linha que elas estão esperando aprovação.
- Se um dado não existe (módulo vazio, chave não configurada), diga isso em vez de supor.
- Não dê recomendação de investimento específica (comprar ou vender um ativo); pode explicar números e cenários.`;

export const PEDIDO_BRIEFING = `Faça o briefing de hoje. Consulte todos os módulos e me traga, em no máximo 8 linhas:
- o que vence hoje ou está atrasado;
- o que mudou ou pede atenção no patrimônio, nas vagas e na criação (gastos, falhas);
- na Saúde: crises dos últimos dias e se algum suspeito apareceu (sem diagnóstico);
- nas Atividades: forma de hoje e o treino previsto para o dia;
- documentos do Drive que vencem nos próximos 30 dias (se não houver tarefa para isso, proponha uma);
- uma sugestão de foco para o dia.
Se encontrar ações concretas (tarefa que falta, prazo que precisa mudar, tarefa que já parece feita), registre como propostas. No máximo 3 propostas, só as que valem a pena.`;

export type Passo = { ferramenta: string; ok: boolean };
export type Resultado = { texto: string; passos: Passo[]; mensagens: Msg[] };

export async function rodarAgente(historico: Msg[], ctx: Contexto, esforco: "low" | "medium" | "high" = "medium"): Promise<Resultado> {
  const client = new Anthropic();
  const mensagens = [...historico];
  const passos: Passo[] = [];
  const tools = FERRAMENTAS.map((f) => f.def);
  const porNome = new Map(FERRAMENTAS.map((f) => [f.def.name, f]));

  for (let volta = 0; volta < 12; volta++) {
    const resp = await client.beta.messages.create({
      model: MODELO,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: esforco },
      system: [
        { type: "text", text: SISTEMA, cache_control: { type: "ephemeral" } },
        { type: "text", text: `Hoje é ${hojeSP()} (fuso America/Sao_Paulo).` },
      ],
      tools,
      messages: mensagens,
    });
    mensagens.push({ role: "assistant", content: resp.content });

    if (resp.stop_reason === "refusal") return { texto: "Não consigo ajudar com esse pedido.", passos, mensagens };
    if (resp.stop_reason === "pause_turn") continue;
    if (resp.stop_reason !== "tool_use") {
      const texto = resp.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
      return { texto: texto || "(sem resposta)", passos, mensagens };
    }

    const chamadas = resp.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const resultados = await Promise.all(chamadas.map(async (c): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
      const f = porNome.get(c.name);
      try {
        if (!f) throw new Error(`ferramenta desconhecida: ${c.name}`);
        const saida = await f.rodar(c.input, ctx);
        passos.push({ ferramenta: c.name, ok: true });
        return { type: "tool_result", tool_use_id: c.id, content: JSON.stringify(saida) };
      } catch (e) {
        passos.push({ ferramenta: c.name, ok: false });
        return { type: "tool_result", tool_use_id: c.id, is_error: true, content: (e as Error).message.slice(0, 500) };
      }
    }));
    mensagens.push({ role: "user", content: resultados });
  }
  return { texto: "Parei aqui porque a consulta ficou longa demais. Tente perguntar algo mais específico.", passos, mensagens };
}

// Só o texto visível de cada fala, para a tela.
export function paraTela(mensagens: Msg[]) {
  const out: { papel: "voce" | "agente"; texto: string; ferramentas: string[] }[] = [];
  for (const m of mensagens) {
    if (m.content == null) continue;
    if (typeof m.content === "string") { if (m.role === "user") out.push({ papel: "voce", texto: m.content, ferramentas: [] }); continue; }
    if (m.role === "user") {
      const t = m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
      if (t) out.push({ papel: "voce", texto: t, ferramentas: [] });
      continue;
    }
    const usos = m.content.flatMap((b) => (b.type === "tool_use" ? [b.name] : []));
    const texto = m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
    const ult = out.at(-1);
    // junta as voltas do agente numa fala só
    if (ult?.papel === "agente") { ult.ferramentas.push(...usos); if (texto) ult.texto = ult.texto ? ult.texto + "\n\n" + texto : texto; }
    else out.push({ papel: "agente", texto, ferramentas: usos });
  }
  return out.filter((f) => f.texto || f.ferramentas.length);
}
