import { start } from "workflow/api";
import { db, usuarioAtual } from "@/lib/estudio/supabase";
import { DEFAULT_CONFIG, type VideoConfig } from "@/lib/estudio/types";
import { makeVideo } from "@/workflows/make-video";

export async function GET() {
  const uid = await usuarioAtual();
  const { data, error } = await db()
    .from("midia_videos")
    .select("id, status, stage, theme, script->title, final_score, cost_usd, thumbnail_url, final_video_url, series_id, episode_number, created_at")
    .eq("user_id", uid)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json(data);
}

export async function POST(request: Request) {
  try {
    const uid = await usuarioAtual();
    const body = (await request.json()) as Partial<VideoConfig>;
    const config: VideoConfig = {
      ...DEFAULT_CONFIG,
      ...body,
      durationSec: Math.min(120, Math.max(10, Number(body.durationSec ?? DEFAULT_CONFIG.durationSec))),
      maxAttempts: Math.min(5, Math.max(1, Number(body.maxAttempts ?? DEFAULT_CONFIG.maxAttempts))),
      minScore: Math.min(10, Math.max(0, Number(body.minScore ?? DEFAULT_CONFIG.minScore))),
      budgetUsd: Math.min(200, Math.max(1, Number(body.budgetUsd ?? DEFAULT_CONFIG.budgetUsd))),
    };

    let episode = 1;
    if (config.seriesId) {
      const { count } = await db().from("midia_videos").select("id", { count: "exact", head: true }).eq("series_id", config.seriesId).eq("user_id", uid).eq("status", "done");
      episode = (count ?? 0) + 1;
    }

    const { data: run, error } = await db()
      .from("midia_videos")
      .insert({ user_id: uid, config, series_id: config.seriesId || null, episode_number: episode, status: "queued", stage: "fila" })
      .select("id")
      .single();
    if (error || !run) throw new Error(error?.message ?? "Não consegui criar a produção");

    const wf = await start(makeVideo, [run.id]);
    await db().from("midia_videos").update({ workflow_run_id: wf.runId }).eq("id", run.id);
    return Response.json({ id: run.id });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
