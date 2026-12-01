// Tipos e opções compartilhados entre o formulário, a API e o pipeline.

export const STYLE_PRESETS = {
  animacao3d:
    "high-end 3D animated feature film look, stylized characters with expressive faces, soft global illumination, subsurface scattering, rich saturated colors, cinematic depth of field",
  realista:
    "photorealistic live-action cinematography, natural skin textures, anamorphic lens, film grain, motivated lighting, shallow depth of field",
  anime:
    "high-quality Japanese anime style, clean line art, cel shading, vibrant colors, dynamic camera, painterly backgrounds",
  cartoon2d:
    "modern 2D cartoon animation, bold outlines, flat vibrant colors, squash-and-stretch motion, playful design",
  stopmotion:
    "handcrafted stop-motion claymation look, visible fingerprints on clay, miniature practical sets, warm tungsten lighting",
  documental:
    "premium documentary look, handheld and gimbal shots, natural light, realistic textures, observational framing",
} as const;

export type StyleKey = keyof typeof STYLE_PRESETS | "custom";

export const STYLE_LABELS: Record<StyleKey, string> = {
  animacao3d: "Animação 3D (estilo Pixar)",
  realista: "Realista / cinema",
  anime: "Anime",
  cartoon2d: "Desenho 2D",
  stopmotion: "Stop-motion / massinha",
  documental: "Documentário",
  custom: "Outro (descrevo eu)",
};

export type VideoConfig = {
  // Continuação
  seriesId?: string | null; // se vier, é um novo episódio dessa série
  // Conteúdo
  theme: string; // vazio = a IA pesquisa e escolhe
  niche: string; // ex: "curiosidades de aviação", "fábulas infantis"
  style: StyleKey;
  customStyle: string;
  tone: string; // engraçado, emocionante, épico...
  audience: string;
  extraInstructions: string;
  // Formato
  durationSec: number; // 30 a 90
  aspectRatio: "16:9" | "9:16" | "1:1";
  resolution: "480p" | "720p" | "1080p";
  videoModel: VideoModel;
  // Som
  nativeAudio: boolean; // efeitos/ambiente/falas gerados pelo próprio Seedance
  music: boolean;
  musicStyle: string;
  musicUrl: string; // link de uma trilha sua (mp3) — se preenchido, não gera trilha com IA (custo zero)
  narration: boolean;
  narrationVoice: string;
  language: string; // idioma das falas/narração
  // Controle de qualidade e custo
  minScore: number; // nota mínima por cena (0-10)
  maxAttempts: number; // tentativas por cena
  budgetUsd: number; // teto de gasto
};

export const DEFAULT_CONFIG: VideoConfig = {
  seriesId: null,
  theme: "",
  niche: "",
  style: "animacao3d",
  customStyle: "",
  tone: "emocionante com toques de humor",
  audience: "público geral",
  extraInstructions: "",
  durationSec: 60,
  aspectRatio: "16:9",
  resolution: "720p",
  videoModel: "h3turbo",
  nativeAudio: true,
  music: true,
  musicStyle: "",
  musicUrl: "",
  narration: false,
  narrationVoice: "Brian",
  language: "português do Brasil",
  minScore: 7,
  maxAttempts: 3,
  budgetUsd: 8,
};

export type Shot = {
  idx: number;
  duration: number; // 4-15 s
  description_pt: string; // o que acontece (para você ler)
  keyframe_prompt_en: string; // o quadro inicial da cena (vira imagem do storyboard)
  prompt_en: string; // o movimento/ação a partir do quadro inicial
  continues_previous: boolean; // começa onde a anterior terminou?
};

export type Script = {
  title: string;
  logline: string;
  character_bible: string; // descrição fixa dos personagens/mundo
  reference_image_prompt: string; // prompt da folha de personagem
  style_prompt: string; // bloco de estilo repetido em todas as cenas
  shots: Shot[];
  music_prompt: string;
  narration_text: string; // vazio se não houver narração
};

export type ShotVerdict = {
  score: number;
  issues: string[];
  improved_prompt_en?: string;
};

export type FinalReview = {
  score: number;
  critique_pt: string;
  strengths: string[];
  weaknesses: string[];
  social_title: string;
  caption: string;
  hashtags: string[];
  episode_summary: string;
  continuity_notes: string;
};

export function stylePrompt(cfg: VideoConfig): string {
  if (cfg.style === "custom") return cfg.customStyle || STYLE_PRESETS.animacao3d;
  return STYLE_PRESETS[cfg.style];
}

// ---------- Modelos de vídeo (todos via fal.ai) ----------

export type VideoModel = "h3turbo" | "h3max" | "seedance_fast" | "seedance";

export const VIDEO_MODELS: Record<VideoModel, { label: string; hint: string }> = {
  h3turbo: { label: "MiniMax H3 Max Turbo", hint: "o mais barato e rápido — ideal para validar (padrão)" },
  h3max: { label: "MiniMax H3 Max", hint: "excelente custo-benefício" },
  seedance_fast: { label: "Seedance 2.0 Fast", hint: "qualidade de cinema, até 720p" },
  seedance: { label: "Seedance 2.0", hint: "o topo de linha — e o mais caro" },
};

const SEEDANCE_PRICE_PER_K_TOKENS = { seedance: 0.014, seedance_fast: 0.0112 };
const SEEDANCE_PIXELS = { "480p": 854 * 480, "720p": 1280 * 720, "1080p": 1920 * 1080 };
// US$ por segundo (o Turbo custa metade do H3 Max em todas as resoluções)
const H3_PRICE = { "480p": 0.05, "720p": 0.08, "1080p": 0.16 };

export function effectiveResolution(cfg: VideoConfig): VideoConfig["resolution"] {
  if (cfg.videoModel === "seedance_fast" && cfg.resolution === "1080p") return "720p";
  return cfg.resolution;
}

export function estimateShotCost(cfg: VideoConfig, seconds: number): number {
  const res = effectiveResolution(cfg);
  switch (cfg.videoModel) {
    case "seedance":
    case "seedance_fast": {
      const tokens = (SEEDANCE_PIXELS[res] * seconds * 24) / 1024;
      return (tokens / 1000) * SEEDANCE_PRICE_PER_K_TOKENS[cfg.videoModel];
    }
    case "h3max":
      return H3_PRICE[res] * seconds;
    case "h3turbo":
      return (H3_PRICE[res] / 2) * seconds;
  }
}

/** Endpoints de imagem→vídeo: o modelo anima o quadro do storyboard (início) até o próximo (fim, opcional). */
export function buildVideoRequest(
  cfg: VideoConfig,
  prompt: string,
  startImage: string,
  endImage: string | null,
  durationSec: number,
): { endpoint: string; fallbackEndpoint: string | null; input: Record<string, unknown> } {
  const res = effectiveResolution(cfg);
  if (cfg.videoModel === "seedance" || cfg.videoModel === "seedance_fast") {
    return {
      endpoint: cfg.videoModel === "seedance" ? "bytedance/seedance-2.0/image-to-video" : "bytedance/seedance-2.0/fast/image-to-video",
      fallbackEndpoint: cfg.videoModel === "seedance_fast" ? "bytedance/seedance-2.0/image-to-video" : null,
      input: {
        prompt,
        image_url: startImage,
        ...(endImage ? { end_image_url: endImage } : {}),
        duration: String(durationSec),
        resolution: res,
        aspect_ratio: cfg.aspectRatio,
        generate_audio: cfg.nativeAudio,
        return_last_frame: true,
      },
    };
  }
  return {
    endpoint: cfg.videoModel === "h3max" ? "minimax/h3-max/image-to-video" : "minimax/h3-max-turbo/image-to-video",
    fallbackEndpoint: cfg.videoModel === "h3turbo" ? "minimax/h3-max/image-to-video" : null,
    input: {
      prompt,
      prompt_expansion_mode: "disabled",
      image_url: startImage,
      ...(endImage ? { end_image_url: endImage } : {}),
      duration: durationSec,
      resolution: res === "480p" ? "480P" : res === "720p" ? "768P" : "1080P",
    },
  };
}

// Custos fora do vídeo, calibrados com a fatura real do fal.ai
export const COSTS = {
  image: 0.15, // Nano Banana Pro, por imagem (personagem e quadros do storyboard)
  perShotOverhead: 0, // extrair frames (ffmpeg do fal: grátis)
  assembly: 0, // juntar + mixar (grátis)
  music: 0.6, // ElevenLabs Music: ~US$ 0,60 por trilha até 1 min (fatura real)
};

export function estimateRunCost(cfg: VideoConfig): { min: number; max: number } {
  const video = estimateShotCost(cfg, cfg.durationSec);
  const shots = Math.ceil(cfg.durationSec / 8);
  const storyboard = COSTS.image * (1 + shots * 1.3); // personagem + quadros (com alguns refeitos)
  const extras =
    storyboard + shots * COSTS.perShotOverhead + COSTS.assembly + (cfg.music && !cfg.musicUrl.trim() ? COSTS.music * Math.max(1, Math.ceil(cfg.durationSec / 60)) : 0);
  // com storyboard aprovado, menos cenas de vídeo precisam ser refeitas
  const retryFactor = 1 + Math.min(cfg.maxAttempts - 1, 2) * 0.2;
  return { min: video + extras, max: video * retryFactor + extras };
}

/** Tempo estimado (minutos) — a maior parte é a geração das cenas, uma de cada vez. */
export function estimateRunMinutes(cfg: VideoConfig): { min: number; max: number } {
  const shots = Math.ceil(cfg.durationSec / 8);
  const perShot = { h3turbo: 0.6, h3max: 1.2, seedance_fast: 2.5, seedance: 4 }[cfg.videoModel]; // gerar + avaliar
  const base = 6; // tema, roteiro, personagem, storyboard, montagem, nota
  return { min: Math.round(base + shots * perShot), max: Math.round(base + shots * perShot * (1 + (cfg.maxAttempts - 1) * 0.5) + 3) };
}
