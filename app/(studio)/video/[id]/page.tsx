"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { browserDb } from "@/lib/estudio/navegador";
import { StatusDot } from "@/components/estudio/status-dot";
import type { FinalReview, Script } from "@/lib/estudio/types";

type Run = {
  id: string;
  status: string;
  stage: string;
  theme: string | null;
  script: Script | null;
  reference_image_url: string | null;
  final_video_url: string | null;
  merged_video_url: string | null;
  music_url: string | null;
  final_score: number | null;
  story_score: number | null;
  story_notes: string | null;
  review: FinalReview | null;
  cost_usd: number;
  error: string | null;
  series_id: string | null;
  episode_number: number;
  config: { budgetUsd: number; durationSec: number; videoModel: string };
  created_at: string;
  finished_at: string | null;
};
type ShotRow = {
  idx: number;
  duration: number;
  description: string | null;
  prompt: string | null;
  keyframe_prompt: string | null;
  status: string;
  attempts: number;
  video_url: string | null;
  keyframe_url: string | null;
  keyframe_ok: boolean | null;
  keyframe_notes: string | null;
  score: number | null;
  verdict: { issues?: string[]; frames?: string[] } | null;
  cost_usd: number;
};
type EventRow = { id: number; level: string; stage: string | null; message: string; data: Record<string, unknown> | null; created_at: string };

const STAGES = [
  ["tema", "Tema"],
  ["roteiro", "Roteiro"],
  ["personagem", "Personagem"],
  ["storyboard", "Storyboard"],
  ["cenas", "Cenas"],
  ["som", "Som"],
  ["montagem", "Montagem"],
  ["avaliacao", "Nota"],
  ["pronto", "Pronto"],
] as const;

export default function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [run, setRun] = useState<Run | null>(null);
  const [shots, setShots] = useState<ShotRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const logRef = useRef<HTMLDivElement>(null);

  // carga inicial + tempo real
  useEffect(() => {
    const sb = browserDb();
    sb.from("midia_videos").select("*").eq("id", id).single().then(({ data }) => data && setRun(data));
    sb.from("midia_cenas").select("*").eq("run_id", id).order("idx").then(({ data }) => data && setShots(data));
    sb.from("midia_eventos").select("*").eq("run_id", id).order("id").then(({ data }) => data && setEvents(data));

    const ch = sb
      .channel(`run-${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "runs", filter: `id=eq.${id}` }, (p) => setRun(p.new as Run))
      .on("postgres_changes", { event: "*", schema: "public", table: "shots", filter: `run_id=eq.${id}` }, (p) => {
        const row = p.new as ShotRow;
        if (!row || row.idx === undefined) return;
        setShots((prev) => [...prev.filter((s) => s.idx !== row.idx), row].sort((a, b) => a.idx - b.idx));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "events", filter: `run_id=eq.${id}` }, (p) =>
        setEvents((prev) => (prev.some((e) => e.id === (p.new as EventRow).id) ? prev : [...prev, p.new as EventRow])),
      )
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [id]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [events.length]);

  const elapsed = useMemo(() => {
    if (!run) return "";
    const end = run.finished_at ? new Date(run.finished_at).getTime() : now;
    const s = Math.max(0, Math.floor((end - new Date(run.created_at).getTime()) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }, [run, now]);

  if (!run) return <div className="p-10 text-blue-900">Carregando...</div>;

  const active = run.status === "running" || run.status === "queued" || run.status === "cancel_requested";
  const stageIdx = STAGES.findIndex(([k]) => k === run.stage);
  const doneShots = shots.filter((s) => s.status === "approved" || s.status === "accepted_low").length;

  return (
    <div className="w-full">
      <Link href="/video" className="text-sm text-blue-700 hover:underline">
        ← voltar
      </Link>

      {/* Cabeçalho */}
      <header className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-600">
            {run.series_id ? `Episódio ${run.episode_number}` : "Produção"} · {run.config.videoModel}
          </p>
          <h1 className="text-3xl font-black tracking-tight text-blue-950">{run.script?.title || run.theme || "Escolhendo o tema..."}</h1>
          {run.script?.logline && <p className="mt-1 max-w-3xl text-blue-900/70">{run.script.logline}</p>}
        </div>
        <div className="flex gap-3">
          <Stat label="Tempo" value={elapsed} />
          <Stat label="Gasto" value={`US$ ${Number(run.cost_usd).toFixed(2)}`} sub={`teto ${run.config.budgetUsd}`} />
          <Stat label="Cenas" value={`${doneShots}/${shots.length || "–"}`} />
          {run.story_score != null && <Stat label="História" value={Number(run.story_score).toFixed(1)} sub="storyboard" />}
          {run.final_score != null && <Stat label="Nota" value={Number(run.final_score).toFixed(1)} />}
        </div>
      </header>

      {/* Etapas */}
      <div className="card mt-6 flex flex-wrap items-center gap-2 p-4">
        {STAGES.map(([k, label], i) => {
          const state = run.status === "done" || i < stageIdx ? "done" : i === stageIdx && active ? "now" : "todo";
          return (
            <div key={k} className="flex items-center gap-2">
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  state === "done" ? "bg-blue-600 text-white" : state === "now" ? "animate-pulse bg-sky-400 text-white" : "bg-blue-50 text-blue-900/50"
                }`}
              >
                {label}
              </span>
              {i < STAGES.length - 1 && <span className="text-blue-200">→</span>}
            </div>
          );
        })}
        <div className="ml-auto flex items-center gap-3 text-sm">
          <StatusDot status={run.status} />
          {run.status === "done" ? "Pronto" : run.status === "failed" ? "Falhou" : run.status === "cancelled" ? "Cancelado" : "Produzindo"}
          {active && run.status !== "cancel_requested" && (
            <button
              onClick={() => fetch(`/api/video/runs/${id}/cancel`, { method: "POST" })}
              className="rounded-lg border border-blue-200 px-3 py-1 text-xs text-blue-800 hover:bg-blue-50"
            >
              Cancelar
            </button>
          )}
        </div>
      </div>

      {run.story_notes && (
        <p className="card mt-4 p-4 text-sm text-blue-950/80">
          <b className="text-blue-700">Diretor sobre o storyboard:</b> {run.story_notes}
        </p>
      )}

      {run.error && run.status === "failed" && <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{run.error}</p>}

      {/* Resultado final */}
      {run.final_video_url && (
        <section className="card mt-6 grid gap-6 p-6 lg:grid-cols-[1.5fr_1fr]">
          <video src={run.final_video_url} controls className="w-full rounded-xl bg-blue-950" />
          <div className="space-y-4">
            {run.review && (
              <>
                <div>
                  <p className="label">Nota do diretor</p>
                  <p className="text-4xl font-black text-blue-700">{Number(run.review.score).toFixed(1)}<span className="text-lg text-blue-900/40">/10</span></p>
                  <p className="mt-2 text-sm text-blue-950/80">{run.review.critique_pt}</p>
                </div>
                <div>
                  <p className="label">Para postar</p>
                  <p className="text-sm font-semibold">{run.review.social_title}</p>
                  <p className="text-sm text-blue-950/80">{run.review.caption}</p>
                  <p className="text-sm text-blue-600">{run.review.hashtags?.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")}</p>
                </div>
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <a href={`${run.final_video_url}${run.final_video_url.includes("blob.vercel-storage") ? "?download=1" : ""}`} target="_blank" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white">
                ⬇ Baixar MP4
              </a>
              {run.merged_video_url && run.merged_video_url !== run.final_video_url && (
                <a href={run.merged_video_url} target="_blank" className="rounded-xl border border-blue-300 px-4 py-2 text-sm text-blue-800">
                  Versão só com som original
                </a>
              )}
              {run.series_id && (
                <Link href={`/video?serie=${run.series_id}`} className="rounded-xl border border-blue-300 px-4 py-2 text-sm font-semibold text-blue-800">
                  ➜ Continuar o enredo
                </Link>
              )}
            </div>
          </div>
        </section>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        {/* Cenas */}
        <section className="space-y-4">
          {run.reference_image_url && (
            <div className="card p-4">
              <p className="label">Personagem de referência</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={run.reference_image_url} alt="" className="max-h-56 rounded-xl" />
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {shots.map((s) => (
              <div key={s.idx} className="card overflow-hidden">
                <div className="aspect-video bg-blue-50">
                  {s.video_url && s.status !== "generating" ? (
                    <video src={s.video_url} poster={s.keyframe_url ?? undefined} controls muted className="h-full w-full object-cover" />
                  ) : s.keyframe_url ? (
                    <div className="relative h-full w-full">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={s.keyframe_url} alt="" className="h-full w-full object-cover" />
                      <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                        {s.status === "generating" ? "animando..." : "storyboard"}
                      </span>
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-blue-900/40">
                      {s.status === "storyboard" ? "desenhando quadro..." : "aguardando"}
                    </div>
                  )}
                </div>
                <div className="space-y-1 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <b>
                      Tomada {s.idx + 1} · {s.duration}s
                    </b>
                    <ShotBadge s={s} />
                  </div>
                  <p className="text-blue-950/70">{s.description}</p>
                  {s.keyframe_ok === false && s.keyframe_notes && <p className="text-xs text-indigo-700">✎ storyboard: {s.keyframe_notes}</p>}
                  {s.verdict?.issues && s.verdict.issues.length > 0 && s.status !== "approved" && (
                    <p className="text-xs text-amber-700">⚠ {s.verdict.issues.slice(0, 2).join("; ")}</p>
                  )}
                  <p className="text-xs text-blue-900/50">
                    {s.attempts} tentativa(s) · US$ {Number(s.cost_usd).toFixed(2)}
                  </p>
                  {(s.prompt || s.keyframe_url) && (
                    <details className="text-xs">
                      <summary className="cursor-pointer text-blue-700">Ver prompts e arquivos</summary>
                      <div className="mt-2 space-y-2">
                        {s.keyframe_url && (
                          <a href={s.keyframe_url} target="_blank" className="block text-blue-700 underline">
                            ⬇ Quadro do storyboard (imagem inicial)
                          </a>
                        )}
                        {s.prompt && <CopyBox label="Prompt de animação" text={`${run.script?.style_prompt ?? ""}. ${s.prompt}`} />}
                        {s.keyframe_prompt && <CopyBox label="Prompt do quadro" text={s.keyframe_prompt} />}
                      </div>
                    </details>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Diário ao vivo */}
        <section className="card flex max-h-[80vh] flex-col p-4 lg:sticky lg:top-4">
          <p className="label">Ao vivo</p>
          <div ref={logRef} className="flex-1 space-y-2 overflow-y-auto pr-1">
            {events.map((e) => (
              <div key={e.id} className="flex gap-2 text-sm">
                <span className="shrink-0 font-mono text-xs text-blue-900/40">{new Date(e.created_at).toLocaleTimeString("pt-BR")}</span>
                <span
                  className={
                    e.level === "success" ? "text-emerald-700" : e.level === "warn" ? "text-amber-700" : e.level === "error" ? "text-red-700" : "text-blue-950"
                  }
                >
                  {e.message}
                  {typeof e.data?.reasoning === "string" && <span className="block text-xs text-blue-900/60">{e.data.reasoning}</span>}
                </span>
              </div>
            ))}
            {active && <p className="animate-pulse text-xs text-blue-500">trabalhando...</p>}
          </div>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card min-w-24 px-4 py-2 text-center">
      <p className="text-[10px] font-bold uppercase tracking-wider text-blue-900/50">{label}</p>
      <p className="text-lg font-black text-blue-950">{value}</p>
      {sub && <p className="text-[10px] text-blue-900/40">{sub}</p>}
    </div>
  );
}

function ShotBadge({ s }: { s: ShotRow }) {
  const map: Record<string, [string, string]> = {
    pending: ["na fila", "bg-blue-50 text-blue-900/50"],
    storyboard: ["storyboard", "bg-indigo-50 text-indigo-700 animate-pulse"],
    generating: ["gerando", "bg-sky-100 text-sky-700 animate-pulse"],
    judging: ["avaliando", "bg-indigo-100 text-indigo-700 animate-pulse"],
    approved: [`✓ ${s.score?.toFixed(1)}`, "bg-emerald-100 text-emerald-700"],
    accepted_low: [`~ ${s.score?.toFixed(1)}`, "bg-amber-100 text-amber-700"],
  };
  const [text, cls] = map[s.status] ?? [s.status, "bg-blue-50"];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{text}</span>;
}

function CopyBox({ label, text }: { label: string; text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="rounded-lg bg-blue-50 p-2">
      <div className="mb-1 flex items-center justify-between">
        <b className="text-blue-900">{label}</b>
        <button
          className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white"
          onClick={() => {
            navigator.clipboard.writeText(text);
            setOk(true);
            setTimeout(() => setOk(false), 1500);
          }}
        >
          {ok ? "copiado ✓" : "copiar"}
        </button>
      </div>
      <p className="whitespace-pre-wrap text-blue-950/70">{text}</p>
    </div>
  );
}
