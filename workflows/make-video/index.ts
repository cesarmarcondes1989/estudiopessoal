// O "diretor" do pipeline: orquestra as etapas na ordem. Roda de forma durável no Vercel Workflow —
// pode levar 30+ minutos sem estourar tempo de função, porque cada espera é um "sleep" que não consome nada.
import { sleep } from "workflow";
import { ENDPOINTS } from "@/lib/estudio/endpoints";
import { COSTS, buildVideoRequest, estimateShotCost, type Script } from "@/lib/estudio/types";
import {
  addCost,
  checkJob,
  chooseTheme,
  composeFinal,
  createScript,
  failRun,
  finalReview,
  finishRun,
  grabFrames,
  isCancelled,
  jobResult,
  judge,
  loadRun,
  mergeShots,
  persist,
  report,
  reviewBoard,
  submitVideo,
  saveToSeries,
  submitJob,
  updateShot,
} from "./steps";

class Cancelled extends Error {}

/** Espera um job do fal.ai terminar, consultando a cada 15 s e contando no diário quando o estado muda. */
async function waitFal<T>(runId: string, endpoint: string, requestId: string, label: string, stage: string): Promise<T> {
  let last = "";
  for (let i = 0; i < 160; i++) {
    const s = await checkJob(endpoint, requestId);
    if (s.done) return jobResult<T>(endpoint, requestId);
    const now = s.state === "IN_QUEUE" ? `na fila${s.position !== undefined ? ` (posição ${s.position + 1})` : ""}` : "gerando";
    if (now !== last) {
      await report(runId, `${label}: ${now}...`, stage);
      last = now;
    }
    await sleep("15s");
  }
  throw new Error(`${label} demorou demais (40 min) — desisti.`);
}

function motionPrompt(script: Script, motion: string, hasEnd: boolean): string {
  return `${script.style_prompt}. ${motion}${hasEnd ? " The shot ends exactly on the provided end frame." : ""} Keep the characters exactly as in the first frame. No on-screen text, no subtitles, no watermark.`;
}

function keyframePrompt(script: Script, prompt: string, hasPrevious: boolean): string {
  return `${prompt}. ${script.style_prompt}. Characters must look exactly like the character sheet in the first image${
    hasPrevious ? "; keep setting, props, wardrobe and lighting consistent with the second image (the previous moment of the story)" : ""
  }. Cinematic film still, single frame, no text, no captions, no character sheet layout.`;
}

function languageCode(language: string): string | undefined {
  const l = language.toLowerCase();
  if (l.includes("portug")) return "pt";
  if (l.includes("ingl") || l.includes("english")) return "en";
  if (l.includes("espan") || l.includes("spanish")) return "es";
  return undefined;
}

export async function makeVideo(runId: string) {
  "use workflow";

  try {
    const ctx = await loadRun(runId);
    const cfg = ctx.config;
    let spent = 0;

    // 1. Tema
    await report(runId, "Etapa 1/8 — Tema", "tema");
    const theme = await chooseTheme(runId, ctx);

    // 2. Roteiro
    await report(runId, "Etapa 2/8 — Roteiro", "roteiro");
    const script = await createScript(runId, ctx, theme);
    if (await isCancelled(runId)) throw new Cancelled();

    // 3. Personagem (imagem de referência) — em séries, reaproveita a do episódio 1
    await report(runId, "Etapa 3/8 — Personagem de referência", "personagem");
    let referenceImageUrl: string;
    if (ctx.seriesReferenceImage) {
      referenceImageUrl = ctx.seriesReferenceImage;
      await report(runId, "Usando o mesmo personagem dos episódios anteriores.", "personagem", "success");
    } else {
      const reqId = await submitJob(ENDPOINTS.referenceImage, {
        prompt: `${script.reference_image_prompt}. ${script.style_prompt}. Character design reference sheet, consistent proportions, clean light background, no text labels.`,
        aspect_ratio: "16:9",
        resolution: "2K",
        num_images: 1,
        output_format: "png",
      });
      const img = await waitFal<{ images: { url: string }[] }>(runId, ENDPOINTS.referenceImage, reqId, "Desenhando o personagem", "personagem");
      referenceImageUrl = await persist(img.images[0].url, `runs/${runId}/personagem.png`);
      spent += COSTS.image;
      await addCost(runId, COSTS.image);
    }
    await report(runId, "Personagem pronto.", "personagem", "success", { image: referenceImageUrl });

    // 3b. Storyboard: um quadro por tomada, revisado como história ANTES de gastar com vídeo
    await report(runId, `Etapa 4/8 — Storyboard (${script.shots.length} quadros)`, "storyboard");
    const keyframes: string[] = new Array(script.shots.length).fill("");
    const kfPrompts = script.shots.map((s) => s.keyframe_prompt_en);
    const genKeyframes = async (indexes: number[]) => {
      // gera em paralelo; cada quadro vê o personagem e o quadro anterior (quando já existe)
      const jobs = await Promise.all(
        indexes.map(async (i) => {
          const prev = i > 0 ? keyframes[i - 1] : "";
          const reqId = await submitJob(ENDPOINTS.keyframe, {
            prompt: keyframePrompt(script, kfPrompts[i], Boolean(prev)),
            image_urls: prev ? [referenceImageUrl, prev] : [referenceImageUrl],
            aspect_ratio: cfg.aspectRatio,
            resolution: "1K",
            num_images: 1,
            output_format: "png",
          });
          await updateShot(runId, i, { status: "storyboard" });
          return { i, reqId };
        }),
      );
      for (const j of jobs) {
        const img = await waitFal<{ images: { url: string }[] }>(runId, ENDPOINTS.keyframe, j.reqId, `Quadro ${j.i + 1}`, "storyboard");
        keyframes[j.i] = img.images[0].url;
        spent += COSTS.image;
        await addCost(runId, COSTS.image, j.i);
        await updateShot(runId, j.i, { keyframe_url: keyframes[j.i], keyframe_prompt: kfPrompts[j.i] });
      }
    };
    // 1ª passada: quadros pares e ímpares em duas levas, para cada um já enxergar o anterior
    await genKeyframes(script.shots.map((_, i) => i).filter((i) => i % 2 === 0));
    await genKeyframes(script.shots.map((_, i) => i).filter((i) => i % 2 === 1));
    await report(runId, "Storyboard desenhado. O diretor está revisando a sequência...", "storyboard");

    for (let round = 1; round <= 2; round++) {
      if (await isCancelled(runId)) throw new Cancelled();
      const review = await reviewBoard(
        runId,
        referenceImageUrl,
        script,
        keyframes.map((url, idx) => ({ idx, url, prompt: kfPrompts[idx] })),
      );
      for (const f of review.frames) {
        if (f.idx >= 0 && f.idx < keyframes.length) await updateShot(runId, f.idx, { keyframe_ok: f.ok, keyframe_notes: f.issue || null });
      }
      const redo = review.frames.filter((f) => !f.ok && f.idx >= 0 && f.idx < keyframes.length);
      await report(
        runId,
        `Storyboard: história ${review.story_score.toFixed(1)}/10 — ${review.story_notes}${redo.length ? ` Refazendo ${redo.length} quadro(s).` : " Aprovado ✓"}`,
        "storyboard",
        redo.length ? "warn" : "success",
      );
      if (!redo.length || round === 2) break;
      if (spent + redo.length * COSTS.image > cfg.budgetUsd) break;
      for (const f of redo) if (f.fixed_prompt_en?.trim()) kfPrompts[f.idx] = f.fixed_prompt_en;
      await genKeyframes(redo.map((f) => f.idx));
    }

    // 4. Som em paralelo (começa agora, busca depois)
    let musicJob: string | null = null;
    let ttsJob: string | null = null;
    if (cfg.music && !cfg.musicUrl?.trim()) {
      musicJob = await submitJob(ENDPOINTS.music, {
        prompt: `${script.music_prompt}${cfg.musicStyle ? `. Style: ${cfg.musicStyle}` : ""}`,
        music_length_ms: cfg.durationSec * 1000,
        force_instrumental: true,
      });
      await report(runId, "Compondo a trilha sonora em paralelo...", "cenas");
    }
    if (cfg.narration && script.narration_text.trim()) {
      ttsJob = await submitJob(ENDPOINTS.tts, {
        text: script.narration_text,
        voice: cfg.narrationVoice || "Brian",
        language_code: languageCode(cfg.language),
      });
      await report(runId, "Gravando a narração em paralelo...", "cenas");
    }

    // 5. Cenas: gera → avalia → refaz se precisar
    await report(runId, `Etapa 5/8 — Animando ${script.shots.length} tomadas`, "cenas");
    const approved: { idx: number; videoUrl: string; middleFrame: string; score: number | null }[] = [];
    let budgetHit = false;

    for (const shot of script.shots) {
      let best: { videoUrl: string; lastFrame: string | null; frames: string[]; verdict: { score: number } } | null = null;
      let promptEn = shot.prompt_en;

      for (let attempt = 1; attempt <= cfg.maxAttempts; attempt++) {
        if (await isCancelled(runId)) throw new Cancelled();
        const estimate = estimateShotCost(cfg, shot.duration);
        if (spent + estimate > cfg.budgetUsd) {
          await report(runId, `Teto de US$ ${cfg.budgetUsd} atingido — parando de gerar.`, "cenas", "warn");
          budgetHit = true;
          break;
        }

        const label = `Tomada ${shot.idx + 1}/${script.shots.length}${attempt > 1 ? ` (tentativa ${attempt})` : ""}`;
        await updateShot(runId, shot.idx, { status: "generating", attempts: attempt, prompt: promptEn });
        const next = script.shots[shot.idx + 1];
        const endFrame = next?.continues_previous && keyframes[shot.idx + 1] ? keyframes[shot.idx + 1] : null;
        const req = buildVideoRequest(cfg, motionPrompt(script, promptEn, Boolean(endFrame)), keyframes[shot.idx], endFrame, shot.duration);
        const { endpoint, requestId: reqId } = await submitVideo(req.endpoint, req.fallbackEndpoint, req.input);
        const out = await waitFal<{ video: { url: string }; last_frame?: { url: string } }>(runId, endpoint, reqId, label, "cenas");
        spent += estimate;
        await addCost(runId, estimate, shot.idx);

        await updateShot(runId, shot.idx, { status: "judging", video_url: out.video.url });
        await report(runId, `${label}: avaliando a qualidade...`, "cenas");
        const frames = await grabFrames(out.video.url, keyframes[shot.idx], out.last_frame?.url ?? null);
        spent += COSTS.perShotOverhead;
        await addCost(runId, COSTS.perShotOverhead, shot.idx);
        const verdict = await judge({
          referenceImageUrl,
          frameUrls: frames,
          shotDescription: shot.description_pt,
          prompt: promptEn,
          characterBible: script.character_bible,
        });
        await updateShot(runId, shot.idx, { score: verdict.score, verdict: { ...verdict, frames } });

        if (!best || verdict.score > best.verdict.score) {
          best = { videoUrl: out.video.url, lastFrame: out.last_frame?.url ?? frames[frames.length - 1] ?? null, frames, verdict };
        }
        if (verdict.score >= cfg.minScore) {
          await report(runId, `${label}: nota ${verdict.score.toFixed(1)} ✓ aprovada`, "cenas", "success");
          break;
        }
        await report(
          runId,
          `${label}: nota ${verdict.score.toFixed(1)} — abaixo de ${cfg.minScore}. ${verdict.issues.slice(0, 2).join("; ")}`,
          "cenas",
          "warn",
        );
        if (verdict.improved_prompt_en?.trim()) promptEn = verdict.improved_prompt_en;
      }

      if (!best) break; // estourou o orçamento antes de gerar esta tomada
      const ok = best.verdict.score >= cfg.minScore;
      await updateShot(runId, shot.idx, {
        status: ok ? "approved" : "accepted_low",
        video_url: best.videoUrl,
        last_frame_url: best.lastFrame,
        score: best.verdict.score,
      });
      if (!ok) await report(runId, `Tomada ${shot.idx + 1}: fiquei com a melhor tentativa (nota ${best.verdict.score.toFixed(1)}).`, "cenas", "warn");
      approved.push({ idx: shot.idx, videoUrl: best.videoUrl, middleFrame: best.frames[1] ?? best.frames[0], score: best.verdict.score });
      if (budgetHit) break;
    }

    if (approved.length === 0) throw new Error("Nenhuma tomada foi gerada (orçamento baixo demais?).");

    // 6. Som
    await report(runId, "Etapa 6/8 — Som", "som");
    let musicUrl: string | null = null;
    let narrationUrl: string | null = null;
    if (musicJob) {
      const m = await waitFal<{ audio: { url: string } }>(runId, ENDPOINTS.music, musicJob, "Trilha sonora", "som");
      musicUrl = m.audio.url;
      const musicCost = COSTS.music * Math.max(1, Math.ceil(cfg.durationSec / 60));
      spent += musicCost;
      await addCost(runId, musicCost);
      await report(runId, "Trilha pronta.", "som", "success", { audio: musicUrl });
    }
    if (cfg.music && cfg.musicUrl?.trim()) {
      musicUrl = cfg.musicUrl.trim();
      await report(runId, "Usando a sua trilha.", "som", "success");
    }
    if (ttsJob) {
      const t = await waitFal<{ audio: { url: string } }>(runId, ENDPOINTS.tts, ttsJob, "Narração", "som");
      narrationUrl = t.audio.url;
      await addCost(runId, (script.narration_text.length / 1000) * 0.1);
      await report(runId, "Narração pronta.", "som", "success", { audio: narrationUrl });
    }

    // 7. Montagem
    await report(runId, "Etapa 7/8 — Montagem", "montagem");
    const totalMs = script.shots.filter((s) => approved.some((a) => a.idx === s.idx)).reduce((a, s) => a + s.duration * 1000, 0);
    const merged = await mergeShots(approved.map((a) => a.videoUrl));
    await report(runId, `${approved.length} tomadas unidas.`, "montagem", "success");
    const final = await composeFinal({ videoUrl: merged, totalMs, musicUrl, narrationUrl });
    await addCost(runId, COSTS.assembly);
    if (musicUrl || narrationUrl) await report(runId, "Trilha e narração mixadas.", "montagem", "success");

    await report(runId, "Salvando os arquivos...", "montagem");
    const mergedPersisted = await persist(merged, `runs/${runId}/cenas-com-som-original.mp4`);
    const finalPersisted = final.videoUrl === merged ? mergedPersisted : await persist(final.videoUrl, `runs/${runId}/video-final.mp4`);

    // 8. Nota final + memória da série
    await report(runId, "Etapa 8/8 — Avaliação final", "avaliacao");
    const review = await finalReview(
      runId,
      script,
      approved.map((a) => a.middleFrame).filter(Boolean),
      approved.map((a) => a.score),
    );
    if (review) await report(runId, `Nota final: ${review.score.toFixed(1)}/10 — ${review.critique_pt}`, "avaliacao", "success");
    await saveToSeries(runId, ctx, script, referenceImageUrl, review);

    await finishRun(runId, {
      reference_image_url: referenceImageUrl,
      music_url: musicUrl,
      narration_url: narrationUrl,
      merged_video_url: mergedPersisted,
      final_video_url: finalPersisted,
      thumbnail_url: final.thumbnailUrl ?? approved[0]?.middleFrame ?? null,
    });
    return { ok: true };
  } catch (e) {
    if (e instanceof Cancelled) {
      await failRun(runId, "Cancelado", true);
      return { ok: false, cancelled: true };
    }
    await failRun(runId, e instanceof Error ? e.message : String(e));
    return { ok: false };
  }
}
