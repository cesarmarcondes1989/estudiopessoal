import Anthropic from "@anthropic-ai/sdk";
import type { FinalReview, Script, ShotVerdict, VideoConfig } from "./types";
import { stylePrompt } from "./types";

const DIRECTOR_MODEL = process.env.CLAUDE_DIRECTOR_MODEL || "claude-opus-5-5";
const JUDGE_MODEL = process.env.CLAUDE_JUDGE_MODEL || "claude-sonnet-5-5";

let _client: Anthropic | null = null;
function ai() {
  if (!_client) {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta ANTHROPIC_API_KEY nas variáveis de ambiente.");
    _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return _client;
}

function textOf(msg: Anthropic.Message): string {
  return msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

/** Força o Claude a responder preenchendo uma "ferramenta" — garante JSON no formato certo. */
async function structured<T>(opts: {
  model: string;
  system: string;
  content: Anthropic.ContentBlockParam[];
  toolName: string;
  description: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}): Promise<T> {
  // Alguns modelos novos não aceitam "forçar" a ferramenta (tool_choice tool/any).
  // Então pedimos com tool_choice auto + instrução clara, e insistimos se ele responder em texto.
  const tool = { name: opts.toolName, description: opts.description, input_schema: opts.schema as Anthropic.Tool.InputSchema };
  const system = `${opts.system}\n\nIMPORTANTE: entregue a resposta SOMENTE chamando a ferramenta "${opts.toolName}". Não escreva texto fora dela.`;
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: opts.content }];
  for (let attempt = 0; attempt < 3; attempt++) {
    const msg = await ai().messages.create({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 8000,
      system,
      tools: [tool],
      tool_choice: { type: "auto" },
      messages,
    });
    const block = msg.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === opts.toolName);
    if (block) return block.input as T;
    // tentou responder em texto: tenta extrair JSON; senão, pede de novo
    const text = textOf(msg);
    const json = text.match(/\{[\s\S]*\}/)?.[0];
    if (json) {
      try {
        return JSON.parse(json) as T;
      } catch {}
    }
    messages.push({ role: "assistant", content: msg.content });
    messages.push({ role: "user", content: `Use a ferramenta "${opts.toolName}" para entregar a resposta.` });
  }
  throw new Error("O Claude não devolveu a resposta estruturada.");
}

// ---------------------------------------------------------------- 1. Tema

export async function pickTheme(cfg: VideoConfig, seriesContext: string | null): Promise<{ theme: string; reasoning: string }> {
  const system = `Você é um produtor criativo de vídeos curtos virais. Escolha UM tema com gancho forte para um vídeo de ${cfg.durationSec} segundos.
Use a busca na web para ver o que está em alta AGORA no nicho pedido (tendências, datas, curiosidades, debates) — mas fuja do óbvio.
Responda em português, no formato:
TEMA: <uma frase>
POR QUÊ: <2-3 frases: por que prende atenção e por que agora>`;
  const ask = [
    `Nicho / assunto: ${cfg.niche || "livre — surpreenda"}`,
    `Estilo visual: ${cfg.style === "custom" ? cfg.customStyle : cfg.style}`,
    `Tom: ${cfg.tone}`,
    `Público: ${cfg.audience}`,
    cfg.extraInstructions && `Instruções extras: ${cfg.extraInstructions}`,
    seriesContext && `É a continuação de uma série. Contexto:\n${seriesContext}\nO tema deve ser o próximo capítulo natural dessa história.`,
  ]
    .filter(Boolean)
    .join("\n");

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: ask }];
  let msg: Anthropic.Message | null = null;
  for (let i = 0; i < 4; i++) {
    msg = await ai().messages.create({
      model: DIRECTOR_MODEL,
      max_tokens: 3000,
      system,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }],
      messages,
    });
    if (msg.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: msg.content });
  }
  const text = msg ? textOf(msg) : "";
  const theme = text.match(/TEMA:\s*(.+)/i)?.[1]?.trim() || text.split("\n")[0] || "Uma pequena grande aventura";
  const reasoning = text.match(/POR QU[ÊE]:\s*([\s\S]+)/i)?.[1]?.trim() || "";
  return { theme, reasoning };
}

// ---------------------------------------------------------------- 2. Roteiro

const scriptSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "Título curto e chamativo, em português" },
    logline: { type: "string", description: "A história em uma frase, em português" },
    character_bible: {
      type: "string",
      description:
        "Descrição visual FIXA e detalhada (em inglês) de cada personagem e do cenário principal: formas, cores, roupas, materiais, traços marcantes. Será repetida em todas as cenas.",
    },
    reference_image_prompt: {
      type: "string",
      description:
        "Prompt em inglês para gerar UMA imagem de referência: folha de personagem (character turnaround sheet) com o(s) personagem(ns) principal(is) de frente, perfil e costas, no estilo visual pedido, fundo neutro claro.",
    },
    style_prompt: { type: "string", description: "Bloco de estilo visual em inglês, igual para todas as cenas" },
    shots: {
      type: "array",
      items: {
        type: "object",
        properties: {
          duration: { type: "integer", minimum: 4, maximum: 15 },
          description_pt: { type: "string", description: "O que acontece nesta tomada, em português, 1-2 frases" },
          keyframe_prompt_en: {
            type: "string",
            description:
              "Em inglês: o QUADRO INICIAL desta tomada como uma foto parada — quem está onde, pose, expressão, cenário, enquadramento, luz. Vai virar a imagem do storyboard.",
          },
          prompt_en: {
            type: "string",
            description:
              "Em inglês: o MOVIMENTO a partir do quadro inicial — a ação que acontece, movimento de câmera, ritmo, emoção. Uma ação só. Se houver fala, escreva entre aspas e diga o idioma.",
          },
          continues_previous: { type: "boolean", description: "true se começa exatamente onde a anterior terminou (mesma ação contínua)" },
        },
        required: ["duration", "description_pt", "keyframe_prompt_en", "prompt_en", "continues_previous"],
      },
    },
    music_prompt: { type: "string", description: "Descrição em inglês da trilha instrumental: gênero, instrumentos, andamento, arco emocional ao longo do vídeo" },
    narration_text: { type: "string", description: "Texto da narração no idioma pedido (ou vazio se não houver narração)" },
  },
  required: ["title", "logline", "character_bible", "reference_image_prompt", "style_prompt", "shots", "music_prompt", "narration_text"],
};

export async function writeScript(cfg: VideoConfig, theme: string, seriesContext: string | null): Promise<Script> {
  const system = `Você é um diretor e roteirista de curtas premiados, especialista em vídeos gerados por IA (Seedance, MiniMax H3).
Regras de ouro para IA de vídeo:
- Cada tomada mostra UMA ação clara e simples; nada de várias coisas acontecendo ao mesmo tempo.
- Descreva o que a câmera VÊ, não sentimentos abstratos.
- Personagens SEMPRE descritos da mesma forma (use a bíblia).
- Cada tomada tem um QUADRO INICIAL (foto parada, vira storyboard) e um MOVIMENTO (o que acontece a partir dele). O quadro inicial de uma tomada deve ser a consequência visual lógica da anterior — a história tem que ser entendida só olhando os quadros em sequência.
- Prefira poucos cenários e uma linha de ação simples, que dê para entender sem diálogo.
- Estrutura: gancho nos primeiros 3 segundos, conflito, virada, final que dá vontade de assistir de novo (ou continuar a série).
- Evite texto escrito na tela, multidões e mãos fazendo tarefas minuciosas.
- Durações das tomadas entre 5 e 12 s, somando exatamente ${cfg.durationSec} s.
- ${cfg.nativeAudio ? `O modelo gera som e falas sincronizadas: inclua efeitos sonoros e, se fizer sentido, falas curtas em ${cfg.language}.` : "Sem falas: o vídeo é só imagem e música."}
- ${cfg.narration ? `Haverá narração em off em ${cfg.language}: escreva o texto com ~2,3 palavras por segundo no máximo, ${Math.round(cfg.durationSec * 2.3)} palavras no total.` : "Sem narração: narration_text deve ser vazio."}`;

  const content = [
    `TEMA: ${theme}`,
    `Duração total: ${cfg.durationSec} s | Formato: ${cfg.aspectRatio}`,
    `Estilo visual: ${stylePrompt(cfg)}`,
    `Tom: ${cfg.tone} | Público: ${cfg.audience}`,
    cfg.music && `Trilha: ${cfg.musicStyle || "você escolhe a que combina"}`,
    cfg.extraInstructions && `Instruções extras: ${cfg.extraInstructions}`,
    seriesContext &&
      `CONTINUAÇÃO DE SÉRIE — mantenha personagens e mundo idênticos e continue a história:\n${seriesContext}`,
  ]
    .filter(Boolean)
    .join("\n");

  const script = await structured<Omit<Script, "shots"> & { shots: Omit<Script["shots"][number], "idx">[] }>({
    model: DIRECTOR_MODEL,
    system,
    content: [{ type: "text", text: content }],
    toolName: "entregar_roteiro",
    description: "Entrega o roteiro completo do vídeo.",
    schema: scriptSchema,
    maxTokens: 10000,
  });

  // garante que a soma das durações bate com o pedido
  const shots = script.shots.map((s, i) => ({ ...s, idx: i, duration: Math.min(15, Math.max(4, Math.round(s.duration))) }));
  let diff = cfg.durationSec - shots.reduce((a, s) => a + s.duration, 0);
  for (let i = shots.length - 1; diff !== 0 && i >= 0; i--) {
    const room = diff > 0 ? 15 - shots[i].duration : shots[i].duration - 4;
    const delta = Math.sign(diff) * Math.min(Math.abs(diff), room);
    shots[i].duration += delta;
    diff -= delta;
  }
  return { ...script, shots };
}

// ---------------------------------------------------------------- 3. Revisão do storyboard

const storyboardSchema = {
  type: "object",
  properties: {
    story_score: { type: "number", minimum: 0, maximum: 10, description: "A sequência conta a história com clareza? 0-10" },
    story_notes: { type: "string", description: "Comentário curto em português sobre a narrativa visual" },
    frames: {
      type: "array",
      items: {
        type: "object",
        properties: {
          idx: { type: "integer", description: "Índice do quadro (começa em 0)" },
          ok: { type: "boolean" },
          issue: { type: "string", description: "Se não está ok: o problema, em português" },
          fixed_prompt_en: { type: "string", description: "Se não está ok: novo prompt do quadro, em inglês, corrigindo o problema" },
        },
        required: ["idx", "ok", "issue", "fixed_prompt_en"],
      },
    },
  },
  required: ["story_score", "story_notes", "frames"],
};

export type StoryboardReview = {
  story_score: number;
  story_notes: string;
  frames: { idx: number; ok: boolean; issue: string; fixed_prompt_en: string }[];
};

export async function reviewStoryboard(args: {
  referenceImageUrl: string;
  script: Script;
  frames: { idx: number; url: string; prompt: string }[];
}): Promise<StoryboardReview> {
  const content: Anthropic.ContentBlockParam[] = [
    { type: "text", text: `HISTÓRIA: ${args.script.title} — ${args.script.logline}\nPERSONAGEM DE REFERÊNCIA:` },
    { type: "image", source: { type: "url", url: args.referenceImageUrl } },
  ];
  for (const f of args.frames) {
    const shot = args.script.shots[f.idx];
    content.push({ type: "text", text: `QUADRO ${f.idx} — deveria mostrar: ${shot.description_pt}\n(prompt: ${f.prompt})` });
    content.push({ type: "image", source: { type: "url", url: f.url } });
  }
  return structured<StoryboardReview>({
    model: DIRECTOR_MODEL,
    system: `Você é o diretor revisando o storyboard antes de gastar com animação. Para cada quadro, diga se está ok.
Reprove um quadro se: o personagem não bate com a referência; não mostra o que a tomada pede; quebra a continuidade com o quadro anterior (cenário, roupa, posição, luz, objetos); ou a sequência fica confusa por causa dele.
Seja prático: reprove só o que realmente atrapalha a história. Para cada reprovado, escreva um prompt corrigido completo.`,
    content,
    toolName: "revisar_storyboard",
    description: "Registra a revisão do storyboard.",
    schema: storyboardSchema,
    maxTokens: 6000,
  });
}

// ---------------------------------------------------------------- 4. Juiz de cada cena

const verdictSchema = {
  type: "object",
  properties: {
    score: { type: "number", minimum: 0, maximum: 10, description: "Nota 0-10" },
    issues: { type: "array", items: { type: "string" }, description: "Problemas encontrados, em português, curtos" },
    improved_prompt_en: {
      type: "string",
      description: "Se a nota for baixa: versão corrigida do prompt em inglês que evita os problemas. Senão, vazio.",
    },
  },
  required: ["score", "issues", "improved_prompt_en"],
};

export async function judgeShot(args: {
  referenceImageUrl: string;
  frameUrls: string[];
  shotDescription: string;
  prompt: string;
  characterBible: string;
}): Promise<ShotVerdict> {
  const content: Anthropic.ContentBlockParam[] = [
    { type: "text", text: "IMAGEM DE REFERÊNCIA DO PERSONAGEM (como ele DEVE parecer):" },
    { type: "image", source: { type: "url", url: args.referenceImageUrl } },
    { type: "text", text: `FRAMES DA TOMADA ANIMADA (início aprovado no storyboard, meio, fim):` },
    ...args.frameUrls.map((url) => ({ type: "image" as const, source: { type: "url" as const, url } })),
    {
      type: "text",
      text: `O QUE A TOMADA DEVERIA MOSTRAR: ${args.shotDescription}\nPROMPT USADO: ${args.prompt}\nBÍBLIA: ${args.characterBible}`,
    },
  ];
  return structured<ShotVerdict>({
    model: JUDGE_MODEL,
    system: `Você é um supervisor de qualidade exigente de um estúdio de animação. Avalie a tomada gerada por IA.
Critérios (pesos): consistência do personagem com a referência (35%), a ação pedida acontece (25%), defeitos visuais — mãos/rostos deformados, objetos derretendo, membros extras, texto ilegível (25%), qualidade cinematográfica (15%).
Seja justo: 7 = utilizável num vídeo profissional; 9+ = excelente. Defeito grosseiro no personagem = no máximo 5.`,
    content,
    toolName: "dar_veredito",
    description: "Registra a avaliação da tomada.",
    schema: verdictSchema,
    maxTokens: 2000,
  });
}

// ---------------------------------------------------------------- 5. Avaliação final

const reviewSchema = {
  type: "object",
  properties: {
    score: { type: "number", minimum: 0, maximum: 10 },
    critique_pt: { type: "string", description: "Crítica honesta em 3-5 frases, como um diretor de criação" },
    strengths: { type: "array", items: { type: "string" } },
    weaknesses: { type: "array", items: { type: "string" } },
    social_title: { type: "string", description: "Título para postar" },
    caption: { type: "string", description: "Legenda para redes sociais" },
    hashtags: { type: "array", items: { type: "string" } },
    episode_summary: { type: "string", description: "Resumo do que aconteceu neste episódio (memória para continuar a série)" },
    continuity_notes: {
      type: "string",
      description: "Como o episódio terminou e ganchos abertos — o que o próximo episódio precisa respeitar",
    },
  },
  required: ["score", "critique_pt", "strengths", "weaknesses", "social_title", "caption", "hashtags", "episode_summary", "continuity_notes"],
};

export async function reviewFinal(args: { script: Script; frameUrls: string[]; shotScores: (number | null)[] }): Promise<FinalReview> {
  const content: Anthropic.ContentBlockParam[] = [
    { type: "text", text: `ROTEIRO:\n${JSON.stringify({ title: args.script.title, logline: args.script.logline, shots: args.script.shots.map((s) => s.description_pt) }, null, 1)}` },
    { type: "text", text: `Notas individuais das tomadas: ${args.shotScores.map((s, i) => `#${i + 1}=${s ?? "?"}`).join(", ")}` },
    { type: "text", text: "Frames do vídeo montado, em ordem:" },
    ...args.frameUrls.map((url) => ({ type: "image" as const, source: { type: "url" as const, url } })),
  ];
  return structured<FinalReview>({
    model: DIRECTOR_MODEL,
    system:
      "Você é o diretor de criação dando a nota final de um curta gerado por IA antes de publicar. Avalie narrativa, continuidade visual entre as tomadas, qualidade e potencial de engajamento. Seja direto e específico.",
    content,
    toolName: "nota_final",
    description: "Registra a avaliação final do vídeo.",
    schema: reviewSchema,
    maxTokens: 3000,
  });
}
