"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { StatusDot } from "@/components/estudio/status-dot";
import {
  DEFAULT_CONFIG,
  estimateRunMinutes,
  STYLE_LABELS,
  VIDEO_MODELS,
  estimateRunCost,
  type StyleKey,
  type VideoConfig,
  type VideoModel,
} from "@/lib/estudio/types";

type RunRow = {
  id: string;
  status: string;
  stage: string;
  theme: string | null;
  title: string | null;
  final_score: number | null;
  cost_usd: number;
  thumbnail_url: string | null;
  series_id: string | null;
  episode_number: number;
  created_at: string;
};
type SeriesRow = { id: string; name: string; reference_image_url: string | null; story_so_far: string };

const TONES = ["emocionante com toques de humor", "engraçado", "épico", "misterioso", "fofo", "educativo", "inspirador"];
const DURATIONS = [15, 30, 60, 90];

export default function Page() {
  return (
    <Suspense>
      <Home />
    </Suspense>
  );
}

function Home() {
  const router = useRouter();
  const params = useSearchParams();
  const [cfg, setCfg] = useState<VideoConfig>({ ...DEFAULT_CONFIG, seriesId: params.get("serie") });
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [series, setSeries] = useState<SeriesRow[]>([]);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/video/runs").then((r) => r.json()).then((d) => Array.isArray(d) && setRuns(d));
    fetch("/api/video/series").then((r) => r.json()).then((d) => Array.isArray(d) && setSeries(d));
  }, []);

  const set = <K extends keyof VideoConfig>(k: K, v: VideoConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const cost = useMemo(() => estimateRunCost(cfg), [cfg]);
  const time = useMemo(() => estimateRunMinutes(cfg), [cfg]);
  const chosenSeries = series.find((s) => s.id === cfg.seriesId);

  async function submit() {
    setSending(true);
    setErr(null);
    try {
      const r = await fetch("/api/video/runs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cfg) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      router.push(`/video/${d.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setSending(false);
    }
  }

  return (
    <div className="w-full">
      <header className="mb-8 flex items-end justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-600">Estúdio IA</p>
          <h1 className="text-3xl font-black tracking-tight text-blue-950">Do tema ao MP4, sem pôr a mão.</h1>
        </div>
        <Link href="/3d" className="rounded-xl border border-blue-300 bg-white px-4 py-2 text-sm font-bold text-blue-800 hover:bg-blue-600 hover:text-white">
          🧊 Gerador 3D
        </Link>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* ---------------- Formulário ---------------- */}
        <section className="card space-y-6 p-6">
          {chosenSeries && (
            <div className="flex items-center gap-3 rounded-xl bg-blue-50 p-3">
              {chosenSeries.reference_image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={chosenSeries.reference_image_url} alt="" className="h-12 w-20 rounded-lg object-cover" />
              )}
              <div className="flex-1 text-sm">
                <b>Continuando a série:</b> {chosenSeries.name}
                <p className="line-clamp-1 text-blue-900/60">{chosenSeries.story_so_far}</p>
              </div>
              <button className="text-xs text-blue-700 underline" onClick={() => set("seriesId", null)}>
                começar do zero
              </button>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label">Tema (deixe vazio e a IA pesquisa o que está em alta)</label>
              <input className="input" value={cfg.theme} onChange={(e) => set("theme", e.target.value)} placeholder="ex: um robozinho que quer aprender a voar" />
            </div>
            <div>
              <label className="label">Nicho / assunto</label>
              <input className="input" value={cfg.niche} onChange={(e) => set("niche", e.target.value)} placeholder="ex: curiosidades de aviação" />
            </div>
            <div>
              <label className="label">Público</label>
              <input className="input" value={cfg.audience} onChange={(e) => set("audience", e.target.value)} />
            </div>
          </div>

          <div>
            <label className="label">Estilo visual</label>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(STYLE_LABELS) as StyleKey[]).map((k) => (
                <button key={k} className={`chip ${cfg.style === k ? "chip-on" : "chip-off"}`} onClick={() => set("style", k)}>
                  {STYLE_LABELS[k]}
                </button>
              ))}
            </div>
            {cfg.style === "custom" && (
              <input className="input mt-2" value={cfg.customStyle} onChange={(e) => set("customStyle", e.target.value)} placeholder="descreva o visual (em inglês funciona melhor)" />
            )}
          </div>

          <div>
            <label className="label">Tom</label>
            <div className="flex flex-wrap gap-2">
              {TONES.map((t) => (
                <button key={t} className={`chip ${cfg.tone === t ? "chip-on" : "chip-off"}`} onClick={() => set("tone", t)}>
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label">Duração</label>
              <div className="flex gap-2">
                {DURATIONS.map((d) => (
                  <button key={d} className={`chip ${cfg.durationSec === d ? "chip-on" : "chip-off"}`} onClick={() => set("durationSec", d)}>
                    {d}s
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center gap-2 text-sm text-blue-900/70">
                ou
                <input
                  type="number"
                  min={10}
                  max={120}
                  className="input w-20"
                  value={cfg.durationSec}
                  onChange={(e) => set("durationSec", Math.min(120, Math.max(10, Number(e.target.value) || 10)))}
                />
                segundos (10 a 120)
              </div>
            </div>
            <div>
              <label className="label">Formato</label>
              <div className="flex gap-2">
                {(["16:9", "9:16", "1:1"] as const).map((a) => (
                  <button key={a} className={`chip ${cfg.aspectRatio === a ? "chip-on" : "chip-off"}`} onClick={() => set("aspectRatio", a)}>
                    {a}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Resolução</label>
              <div className="flex gap-2">
                {(["480p", "720p", "1080p"] as const).map((r) => (
                  <button key={r} className={`chip ${cfg.resolution === r ? "chip-on" : "chip-off"}`} onClick={() => set("resolution", r)}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="label">Modelo de vídeo</label>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(VIDEO_MODELS) as VideoModel[]).map((m) => (
                <button
                  key={m}
                  onClick={() => set("videoModel", m)}
                  className={`rounded-xl border p-3 text-left transition ${cfg.videoModel === m ? "border-blue-600 bg-blue-50 ring-2 ring-blue-200" : "border-blue-100 bg-white hover:border-blue-300"}`}
                >
                  <div className="text-sm font-bold text-blue-950">{VIDEO_MODELS[m].label}</div>
                  <div className="text-xs text-blue-900/60">{VIDEO_MODELS[m].hint}</div>
                  <div className="mt-1 text-xs font-semibold text-blue-700">
                    ~US$ {estimateRunCost({ ...cfg, videoModel: m, maxAttempts: 1 }).min.toFixed(2)} por vídeo
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Toggle label="Som do próprio vídeo (efeitos, ambiente, falas)" value={cfg.nativeAudio} onChange={(v) => set("nativeAudio", v)} />
            <Toggle label="Trilha sonora" value={cfg.music} onChange={(v) => set("music", v)} />
            {cfg.music && (
              <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
                <div>
                  <label className="label">Gerar com IA (~US$ 0,60): estilo</label>
                  <input
                    className="input disabled:opacity-40"
                    disabled={Boolean(cfg.musicUrl.trim())}
                    value={cfg.musicStyle}
                    onChange={(e) => set("musicStyle", e.target.value)}
                    placeholder="ex: orquestral épico, lo-fi, piano"
                  />
                </div>
                <div>
                  <label className="label">…ou use a sua (link de mp3, grátis)</label>
                  <input className="input" value={cfg.musicUrl} onChange={(e) => set("musicUrl", e.target.value)} placeholder="https://.../trilha.mp3" />
                </div>
              </div>
            )}
            <Toggle label="Narração em off" value={cfg.narration} onChange={(v) => set("narration", v)} />
            {cfg.narration && (
              <div>
                <label className="label">Voz</label>
                <select className="input" value={cfg.narrationVoice} onChange={(e) => set("narrationVoice", e.target.value)}>
                  {["Brian", "George", "Daniel", "Roger", "Sarah", "Laura", "Charlotte", "Matilda", "Lily", "Will"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="label">Instruções extras (opcional)</label>
            <textarea className="input min-h-20" value={cfg.extraInstructions} onChange={(e) => set("extraInstructions", e.target.value)} placeholder="ex: final com reviravolta; nada de violência; o personagem nunca fala" />
          </div>

          <details className="rounded-xl bg-blue-50/60 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-blue-900">Controle de qualidade e custo</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label">Nota mínima por cena</label>
                <input type="number" min={0} max={10} step={0.5} className="input" value={cfg.minScore} onChange={(e) => set("minScore", Number(e.target.value))} />
              </div>
              <div>
                <label className="label">Tentativas por cena</label>
                <input type="number" min={1} max={5} className="input" value={cfg.maxAttempts} onChange={(e) => set("maxAttempts", Number(e.target.value))} />
              </div>
              <div>
                <label className="label">Teto de gasto (US$)</label>
                <input type="number" min={1} className="input" value={cfg.budgetUsd} onChange={(e) => set("budgetUsd", Number(e.target.value))} />
              </div>
            </div>
          </details>

          <div className="flex flex-col gap-3 border-t border-blue-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-blue-900/70">
              Custo estimado: <b className="text-blue-950">US$ {cost.min.toFixed(2)} – {Math.min(cost.max, cfg.budgetUsd).toFixed(2)}</b>
              <br />
              Tempo estimado: <b className="text-blue-950">{time.min}–{time.max} min</b>
              <br />
              <span className="text-xs">Pode fechar a página: a produção continua e você acompanha depois.</span>
            </p>
            <button
              onClick={submit}
              disabled={sending}
              className="rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-6 py-3 font-bold text-white shadow-lg shadow-blue-500/30 transition hover:brightness-110 disabled:opacity-60"
            >
              {sending ? "Disparando..." : "🎬 Produzir vídeo"}
            </button>
          </div>
          {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</p>}
        </section>

        {/* ---------------- Listas ---------------- */}
        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-bold text-blue-950">Produções</h2>
            {runs.length === 0 && <p className="text-sm text-blue-900/60">Nenhum vídeo ainda. O primeiro é por conta da casa (brincadeira, é por conta do seu cartão).</p>}
            <ul className="space-y-2">
              {runs.map((r) => (
                <li key={r.id}>
                  <Link href={`/video/${r.id}`} className="flex items-center gap-3 rounded-xl p-2 transition hover:bg-blue-50">
                    <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-blue-100">
                      {r.thumbnail_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.thumbnail_url} alt="" className="h-full w-full object-cover" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-blue-950">{r.title || r.theme || "Escolhendo tema..."}</p>
                      <p className="text-xs text-blue-900/60">
                        <StatusDot status={r.status} /> {statusText(r)} · US$ {Number(r.cost_usd).toFixed(2)}
                        {r.final_score != null && ` · nota ${Number(r.final_score).toFixed(1)}`}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          {series.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-3 font-bold text-blue-950">Séries (continuar um enredo)</h2>
              <ul className="space-y-2">
                {series.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-blue-50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{s.name}</p>
                      <p className="line-clamp-2 text-xs text-blue-900/60">{s.story_so_far}</p>
                    </div>
                    <button
                      className="rounded-lg border border-blue-300 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-600 hover:text-white"
                      onClick={() => {
                        set("seriesId", s.id);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Próximo episódio
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!value)} className="flex items-center gap-3 rounded-xl border border-blue-100 bg-white p-3 text-left text-sm">
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${value ? "bg-blue-600" : "bg-blue-200"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${value ? "left-5" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

function statusText(r: RunRow) {
  if (r.status === "done") return "pronto";
  if (r.status === "failed") return "falhou";
  if (r.status === "cancelled") return "cancelado";
  return `em produção (${r.stage})`;
}
