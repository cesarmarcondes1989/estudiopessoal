// Etapas do pipeline. Cada função "use step" roda isolada, com novas tentativas automáticas
// se der erro de rede, e o resultado fica salvo — se algo cair, o vídeo continua de onde parou.
import { FatalError } from "workflow";
import { put } from "@vercel/blob";
import { db, logEvent, updateRun, type EventLevel } from "@/lib/estudio/supabase";
import { falResult, falRun, falStatus, falSubmit, ENDPOINTS } from "@/lib/estudio/fal";
import { judgeShot, pickTheme, reviewFinal, reviewStoryboard, writeScript, type StoryboardReview } from "@/lib/estudio/claude";
import type { FinalReview, Script, ShotVerdict, VideoConfig } from "@/lib/estudio/types";

export type RunContext = {
  config: VideoConfig;
  seriesId: string | null;
  episode: number;
  seriesContext: string | null;
  seriesReferenceImage: string | null;
  seriesBible: { character_bible?: string; style_prompt?: string } | null;
};

export async function loadRun(runId: string): Promise<RunContext> {
  "use step";
  const { data: run, error } = await db().from("midia_videos").select("*").eq("id", runId).single();
  if (error || !run) throw new FatalError(`Produção ${runId} não encontrada`);
  const config = run.config as VideoConfig;
  let seriesContext: string | null = null;
  let seriesReferenceImage: string | null = null;
  let seriesBible: RunContext["seriesBible"] = null;
  if (run.series_id) {
    const { data: s } = await db().from("midia_series").select("*").eq("id", run.series_id).single();
    const { data: last } = await db()
      .from("midia_videos")
      .select("episode_number, theme, summary, review")
      .eq("series_id", run.series_id)
      .eq("status", "done")
      .order("episode_number", { ascending: false })
      .limit(3);
    if (s) {
      seriesReferenceImage = s.reference_image_url;
      seriesBible = s.bible;
      const previous = (last ?? [])
        .reverse()
        .map((r) => `Episódio ${r.episode_number} — ${r.theme}: ${r.summary ?? ""}`)
        .join("\n");
      const hooks = last?.[last.length - 1]?.review?.continuity_notes;
      seriesContext = [
        `Série: ${s.name}`,
        `Bíblia dos personagens e do mundo: ${s.bible?.character_bible ?? ""}`,
        `Estilo: ${s.bible?.style_prompt ?? ""}`,
        `História até aqui: ${s.story_so_far}`,
        previous && `Últimos episódios:\n${previous}`,
        hooks && `Como terminou o último episódio / ganchos: ${hooks}`,
      ]
        .filter(Boolean)
        .join("\n");
    }
  }
  await updateRun(runId, { status: "running", stage: "inicio" });
  await logEvent(runId, run.series_id ? `Começando o episódio ${run.episode_number} da série.` : "Começando uma produção nova.", { stage: "inicio" });
  return { config, seriesId: run.series_id, episode: run.episode_number, seriesContext, seriesReferenceImage, seriesBible };
}

export async function report(runId: string, message: string, stage?: string, level: EventLevel = "info", data?: unknown) {
  "use step";
  if (stage) await updateRun(runId, { stage });
  await logEvent(runId, message, { stage, level, data });
}

export async function isCancelled(runId: string): Promise<boolean> {
  "use step";
  const { data } = await db().from("midia_videos").select("status").eq("id", runId).single();
  return data?.status === "cancel_requested";
}

// ------------------------------------------------------------- Tema e roteiro

export async function chooseTheme(runId: string, ctx: RunContext): Promise<string> {
  "use step";
  const cfg = ctx.config;
  if (cfg.theme.trim()) {
    await updateRun(runId, { theme: cfg.theme.trim() });
    await logEvent(runId, `Tema definido por você: "${cfg.theme.trim()}"`, { stage: "tema", level: "success" });
    return cfg.theme.trim();
  }
  await logEvent(runId, "Pesquisando na web o que está em alta para escolher o tema...", { stage: "tema" });
  const { theme, reasoning } = await pickTheme(cfg, ctx.seriesContext);
  await updateRun(runId, { theme });
  await logEvent(runId, `Tema escolhido: "${theme}"`, { stage: "tema", level: "success", data: { reasoning } });
  return theme;
}

export async function createScript(runId: string, ctx: RunContext, theme: string): Promise<Script> {
  "use step";
  await logEvent(runId, "Escrevendo o roteiro e dividindo em tomadas...", { stage: "roteiro" });
  const script = await writeScript(ctx.config, theme, ctx.seriesContext);
  // em séries, a bíblia e o estilo da série mandam
  if (ctx.seriesBible?.character_bible) script.character_bible = ctx.seriesBible.character_bible;
  if (ctx.seriesBible?.style_prompt) script.style_prompt = ctx.seriesBible.style_prompt;

  await db().from("midia_cenas").delete().eq("run_id", runId);
  const { error } = await db()
    .from("midia_cenas")
    .insert(
      script.shots.map((s) => ({
        run_id: runId,
        idx: s.idx,
        duration: s.duration,
        description: s.description_pt,
        prompt: s.prompt_en,
        keyframe_prompt: s.keyframe_prompt_en,
      })),
    );
  if (error) throw new Error(error.message);
  await updateRun(runId, { script });
  await logEvent(runId, `Roteiro pronto: "${script.title}" — ${script.shots.length} tomadas.`, {
    stage: "roteiro",
    level: "success",
    data: { logline: script.logline },
  });
  return script;
}

// ------------------------------------------------------------- Jobs no fal.ai

export async function submitJob(endpoint: string, input: Record<string, unknown>): Promise<string> {
  "use step";
  return falSubmit(endpoint, input);
}

/** Envia a geração de vídeo; se o endpoint principal não existir/recusar, tenta o alternativo. */
export async function submitVideo(endpoint: string, fallback: string | null, input: Record<string, unknown>): Promise<{ endpoint: string; requestId: string }> {
  "use step";
  try {
    return { endpoint, requestId: await falSubmit(endpoint, input) };
  } catch (e) {
    if (!fallback) throw e;
    return { endpoint: fallback, requestId: await falSubmit(fallback, input) };
  }
}

export async function checkJob(endpoint: string, requestId: string): Promise<{ done: boolean; state: string; position?: number }> {
  "use step";
  return falStatus(endpoint, requestId);
}

export async function jobResult<T>(endpoint: string, requestId: string): Promise<T> {
  "use step";
  return falResult<T>(endpoint, requestId);
}

export async function addCost(runId: string, usd: number, shotIdx?: number) {
  "use step";
  const { data } = await db().from("midia_videos").select("cost_usd").eq("id", runId).single();
  await updateRun(runId, { cost_usd: Number(data?.cost_usd ?? 0) + usd });
  if (shotIdx !== undefined) {
    const { data: s } = await db().from("midia_cenas").select("cost_usd").eq("run_id", runId).eq("idx", shotIdx).single();
    await db().from("midia_cenas").update({ cost_usd: Number(s?.cost_usd ?? 0) + usd }).eq("run_id", runId).eq("idx", shotIdx);
  }
}

// ------------------------------------------------------------- Cenas

export async function updateShot(runId: string, idx: number, patch: Record<string, unknown>) {
  "use step";
  await db().from("midia_cenas").update({ ...patch, updated_at: new Date().toISOString() }).eq("run_id", runId).eq("idx", idx);
}

/** Frames para o juiz: o início é o quadro do storyboard; extrai só o meio (e o fim, se o modelo não devolveu). */
export async function grabFrames(videoUrl: string, startFrameUrl: string, lastFrameUrl: string | null): Promise<string[]> {
  "use step";
  const get = async (frame_type: "middle" | "last") => {
    const r = await falRun<{ images: { url: string }[] }>(ENDPOINTS.extractFrame, { video_url: videoUrl, frame_type });
    return r.images[0]?.url;
  };
  const [middle, last] = await Promise.all([get("middle"), lastFrameUrl ? Promise.resolve(lastFrameUrl) : get("last")]);
  return [startFrameUrl, middle, last].filter((u): u is string => Boolean(u));
}

export async function reviewBoard(
  runId: string,
  referenceImageUrl: string,
  script: Script,
  frames: { idx: number; url: string; prompt: string }[],
): Promise<StoryboardReview> {
  "use step";
  try {
    const r = await reviewStoryboard({ referenceImageUrl, script, frames });
    await updateRun(runId, { story_score: r.story_score, story_notes: r.story_notes });
    return r;
  } catch (e) {
    await logEvent(runId, `Revisão do storyboard indisponível (${(e as Error).message}) — sigo com os quadros como estão.`, {
      level: "warn",
      stage: "storyboard",
    });
    return { story_score: 7, story_notes: "", frames: frames.map((f) => ({ idx: f.idx, ok: true, issue: "", fixed_prompt_en: "" })) };
  }
}

export async function judge(args: {
  referenceImageUrl: string;
  frameUrls: string[];
  shotDescription: string;
  prompt: string;
  characterBible: string;
}): Promise<ShotVerdict> {
  "use step";
  try {
    const v = await judgeShot(args);
    return { ...v, score: Math.max(0, Math.min(10, Number(v.score))) };
  } catch (e) {
    // se o juiz falhar, não trava o vídeo: aprova com nota neutra
    return { score: 7, issues: [`Avaliação automática indisponível: ${(e as Error).message}`] };
  }
}

// ------------------------------------------------------------- Montagem

export async function mergeShots(videoUrls: string[]): Promise<string> {
  "use step";
  if (videoUrls.length === 1) return videoUrls[0];
  const r = await falRun<{ video: { url: string } }>(ENDPOINTS.mergeVideos, { video_urls: videoUrls, target_fps: 24 });
  return r.video.url;
}

export async function composeFinal(args: { videoUrl: string; totalMs: number; musicUrl: string | null; narrationUrl: string | null }) {
  "use step";
  if (!args.musicUrl && !args.narrationUrl) return { videoUrl: args.videoUrl, thumbnailUrl: null as string | null };
  const tracks: Record<string, unknown>[] = [
    { id: "video", type: "video", keyframes: [{ timestamp: 0, duration: args.totalMs, url: args.videoUrl }] },
  ];
  if (args.musicUrl) tracks.push({ id: "musica", type: "audio", keyframes: [{ timestamp: 0, duration: args.totalMs, url: args.musicUrl }] });
  if (args.narrationUrl)
    tracks.push({ id: "narracao", type: "audio", keyframes: [{ timestamp: 0, duration: args.totalMs, url: args.narrationUrl }] });
  const r = await falRun<{ video_url: string; thumbnail_url: string }>(ENDPOINTS.compose, { tracks });
  return { videoUrl: r.video_url, thumbnailUrl: r.thumbnail_url ?? null };
}

/** Copia um arquivo do fal.ai para o Vercel Blob (permanente). Sem Blob configurado, mantém o link do fal. */
export async function persist(url: string, path: string): Promise<string> {
  "use step";
  if (!process.env.BLOB_READ_WRITE_TOKEN) return url;
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Não consegui baixar ${url}: ${res.status}`);
  const blob = await put(path, res.body, {
    access: "public",
    contentType: res.headers.get("content-type") ?? undefined,
    multipart: true,
    allowOverwrite: true,
  });
  return blob.url;
}

// ------------------------------------------------------------- Final

export async function finalReview(runId: string, script: Script, frameUrls: string[], scores: (number | null)[]): Promise<FinalReview | null> {
  "use step";
  try {
    const review = await reviewFinal({ script, frameUrls, shotScores: scores });
    await updateRun(runId, { review, final_score: review.score, summary: review.episode_summary });
    return review;
  } catch (e) {
    await logEvent(runId, `Não consegui fazer a avaliação final: ${(e as Error).message}`, { level: "warn", stage: "avaliacao" });
    return null;
  }
}

export async function saveToSeries(runId: string, ctx: RunContext, script: Script, referenceImageUrl: string, review: FinalReview | null) {
  "use step";
  const summary = review?.episode_summary ?? script.logline;
  if (ctx.seriesId) {
    const { data: s } = await db().from("midia_series").select("story_so_far").eq("id", ctx.seriesId).single();
    await db()
      .from("midia_series")
      .update({ story_so_far: `${s?.story_so_far ?? ""}\nEp. ${ctx.episode} — ${script.title}: ${summary}`.trim() })
      .eq("id", ctx.seriesId);
    return ctx.seriesId;
  }
  const { data: dono } = await db().from("midia_videos").select("user_id").eq("id", runId).single();
  const { data, error } = await db()
    .from("midia_series")
    .insert({
      user_id: dono?.user_id,
      name: script.title,
      bible: { character_bible: script.character_bible, style_prompt: script.style_prompt },
      reference_image_url: referenceImageUrl,
      story_so_far: `Ep. 1 — ${script.title}: ${summary}`,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await updateRun(runId, { series_id: data.id });
  return data.id as string;
}

export async function finishRun(runId: string, patch: Record<string, unknown>) {
  "use step";
  await updateRun(runId, { ...patch, status: "done", stage: "pronto", finished_at: new Date().toISOString() });
  await logEvent(runId, "Vídeo pronto! 🎬", { stage: "pronto", level: "success" });
}

export async function failRun(runId: string, message: string, cancelled = false) {
  "use step";
  await updateRun(runId, {
    status: cancelled ? "cancelled" : "failed",
    error: message,
    finished_at: new Date().toISOString(),
  });
  await logEvent(runId, cancelled ? "Produção cancelada por você." : `A produção parou: ${message}`, {
    level: cancelled ? "warn" : "error",
  });
}
