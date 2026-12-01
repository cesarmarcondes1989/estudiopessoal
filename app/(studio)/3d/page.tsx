"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { DEFAULT_OPTIONS_3D, FAL_TRELLIS_PRICE, type Options3D, type Provider3D } from "@/lib/estudio/three-d";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace React.JSX {
    interface IntrinsicElements {
      "model-viewer": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string;
        poster?: string;
        "camera-controls"?: boolean;
        "auto-rotate"?: boolean;
        "shadow-intensity"?: string;
        exposure?: string;
      };
    }
  }
}

type Row = {
  id: string;
  provider: Provider3D;
  status: string;
  prompt: string | null;
  image_url: string | null;
  glb_url: string | null;
  options: Options3D;
  queue_ms: number | null;
  exec_ms: number | null;
  details: { bytes?: number; seconds?: Record<string, number> } | null;
  cost_usd: number;
  error: string | null;
  created_at: string;
  finished_at: string | null;
};
type Setup = { runpodConfigured: boolean; workflowSaved: boolean; workflowCustom?: boolean; workflowUpdatedAt: string | null; pricePerHour: number };

export default function Page3D() {
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [provider, setProvider] = useState<Provider3D>("fal");
  const [mode, setMode] = useState<"imagem" | "texto">("imagem");
  const [prompt, setPrompt] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [opts, setOpts] = useState<Options3D>(DEFAULT_OPTIONS_3D);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [showSetup, setShowSetup] = useState(false);

  useEffect(() => {
    import("@google/model-viewer");
    fetch("/api/3d").then((r) => r.json()).then((d) => Array.isArray(d) && setRows(d));
    fetch("/api/3d/setup").then((r) => r.json()).then(setSetup);
  }, []);

  // acompanha as gerações em andamento
  const running = rows.filter((r) => r.status === "running" || r.status === "queued").map((r) => r.id).join(",");
  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      for (const id of running.split(",")) {
        const d = (await fetch(`/api/3d/${id}`).then((r) => r.json())) as Row;
        if (d?.id) setRows((prev) => prev.map((r) => (r.id === d.id ? d : r)));
      }
    }, 4000);
    return () => clearInterval(t);
  }, [running]);

  function pick(f: File | null) {
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : null);
  }

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      let imageUrl: string | undefined;
      if (mode === "imagem") {
        if (!file) throw new Error("Escolha uma imagem.");
        const up = await fetch("/api/3d/upload", { method: "POST", body: JSON.stringify({ filename: file.name }) }).then((r) => r.json());
        if (up.error) throw new Error(up.error);
        const sb = supabaseBrowser();
        const { error } = await sb.storage.from("midia").uploadToSignedUrl(up.path, up.token, file, { contentType: file.type });
        if (error) throw new Error(`Upload: ${error.message}`);
        imageUrl = up.publicUrl;
      }
      const r = await fetch("/api/3d", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider, imageUrl, prompt: mode === "texto" ? prompt : undefined, options: opts }),
      });
      const d = await r.json();
      if (d.id) {
        const row = (await fetch(`/api/3d/${d.id}`).then((x) => x.json())) as Row;
        setRows((prev) => [row, ...prev]);
        setSelected(d.id);
      }
      if (!r.ok) throw new Error(d.error);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const current = rows.find((r) => r.id === selected) ?? rows.find((r) => r.glb_url) ?? null;
  const done = rows.filter((r) => r.status === "done");
  const avg = (p: Provider3D) => {
    const xs = done.filter((r) => r.provider === p);
    if (!xs.length) return null;
    return {
      n: xs.length,
      cost: xs.reduce((a, r) => a + Number(r.cost_usd), 0) / xs.length,
      secs: xs.reduce((a, r) => a + totalSeconds(r), 0) / xs.length,
    };
  };

  return (
    <div className="w-full">
      <Link href="/video" className="text-sm text-blue-700 hover:underline">
        ← Estúdio
      </Link>
      <header className="mt-2 mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-600">Estúdio IA · 3D</p>
        <h1 className="text-3xl font-black tracking-tight text-blue-950">Imagem ou texto → modelo 3D</h1>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        {/* Formulário */}
        <section className="card space-y-5 p-6">
          <div className="flex gap-2">
            {(["imagem", "texto"] as const).map((m) => (
              <button key={m} className={`chip ${mode === m ? "chip-on" : "chip-off"}`} onClick={() => setMode(m)}>
                {m === "imagem" ? "🖼 A partir de imagem" : "✍️ A partir de texto"}
              </button>
            ))}
          </div>

          {mode === "imagem" ? (
            <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-blue-200 bg-blue-50/40 p-4 text-sm text-blue-900/60 hover:border-blue-400">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="" className="max-h-48 rounded-lg" />
              ) : (
                <>Clique para escolher uma foto (objeto inteiro, fundo limpo funciona melhor)</>
              )}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            </label>
          ) : (
            <div>
              <label className="label">Descreva o objeto</label>
              <textarea className="input min-h-24" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="ex: um robozinho de lata laranja com um olho azul, estilo Pixar" />
              <p className="mt-1 text-xs text-blue-900/50">Primeiro a IA desenha uma imagem do objeto (≈ US$ 0,003), depois ela vira 3D.</p>
            </div>
          )}

          <div>
            <label className="label">Onde gerar</label>
            <div className="grid gap-2 sm:grid-cols-2">
              <ProviderCard
                on={provider === "fal"}
                onClick={() => setProvider("fal")}
                title="fal.ai (TRELLIS.2)"
                hint="Funciona na hora, preço fixo"
                price={`US$ ${FAL_TRELLIS_PRICE[opts.resolution].toFixed(2)} por modelo`}
              />
              <ProviderCard
                on={provider === "runpod"}
                onClick={() => setProvider("runpod")}
                title="Minha GPU (RunPod)"
                hint={setup?.runpodConfigured && setup.workflowSaved ? "Pronta" : "Precisa configurar"}
                price={`~US$ ${(setup?.pricePerHour ?? 2.72).toFixed(2)}/h, cobrado por segundo`}
              />
            </div>
            {provider === "runpod" && (
              <button className="mt-2 text-xs font-semibold text-blue-700 underline" onClick={() => setShowSetup((v) => !v)}>
                ⚙ Configurar minha GPU
              </button>
            )}
          </div>

          {provider === "fal" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Detalhe da malha</label>
                <div className="flex gap-2">
                  {([512, 1024, 1536] as const).map((r) => (
                    <button key={r} className={`chip ${opts.resolution === r ? "chip-on" : "chip-off"}`} onClick={() => setOpts({ ...opts, resolution: r })}>
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="label">Textura</label>
                <div className="flex gap-2">
                  {([1024, 2048, 4096] as const).map((t) => (
                    <button key={t} className={`chip ${opts.textureSize === t ? "chip-on" : "chip-off"}`} onClick={() => setOpts({ ...opts, textureSize: t })}>
                      {t / 1024}K
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <button
            onClick={submit}
            disabled={busy}
            className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-6 py-3 font-bold text-white shadow-lg shadow-blue-500/30 hover:brightness-110 disabled:opacity-60"
          >
            {busy ? "Enviando..." : "🧊 Gerar modelo 3D"}
          </button>
          {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</p>}

          {/* Comparativo */}
          {(avg("fal") || avg("runpod")) && (
            <div className="rounded-xl bg-blue-50 p-4 text-sm">
              <p className="label">Comparativo (média por modelo)</p>
              {(["fal", "runpod"] as const).map((p) => {
                const a = avg(p);
                return a ? (
                  <p key={p}>
                    <b>{p === "fal" ? "fal.ai" : "Minha GPU"}</b>: US$ {a.cost.toFixed(3)} · {Math.round(a.secs)} s ({a.n} modelo{a.n > 1 ? "s" : ""})
                  </p>
                ) : null;
              })}
            </div>
          )}
        </section>

        {/* Visualizador */}
        <section className="card overflow-hidden">
          <div className="aspect-square w-full bg-gradient-to-b from-blue-50 to-white">
            {current?.glb_url ? (
              <model-viewer
                key={current.glb_url}
                src={current.glb_url}
                camera-controls
                auto-rotate
                shadow-intensity="1"
                exposure="1"
                style={{ width: "100%", height: "100%" }}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-blue-900/50">
                {current?.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={current.image_url} alt="" className="max-h-48 rounded-xl opacity-80" />
                )}
                {current && (current.status === "running" || current.status === "queued") ? "Gerando o modelo 3D..." : "O modelo aparece aqui. Arraste para girar."}
              </div>
            )}
          </div>
          {current && (
            <div className="flex flex-wrap items-center gap-3 border-t border-blue-100 p-4 text-sm">
              <Badge row={current} />
              <span>US$ {Number(current.cost_usd).toFixed(3)}</span>
              <span>{Math.round(totalSeconds(current))} s</span>
              {current.provider === "runpod" && current.queue_ms != null && (
                <span className="text-xs text-blue-900/60">
                  partida {Math.round(current.queue_ms / 1000)}s · GPU {Math.round((current.exec_ms ?? 0) / 1000)}s
                  {current.details?.seconds && ` (gerar ${current.details.seconds.generate}s)`}
                </span>
              )}
              {current.glb_url && (
                <a href={current.glb_url} download className="ml-auto rounded-lg bg-blue-600 px-3 py-1.5 font-bold text-white">
                  ⬇ Baixar .glb
                </a>
              )}
              {current.status === "failed" && <p className="w-full break-all text-xs text-red-700">{current.error || "Falhou sem mensagem de erro."}</p>}
            </div>
          )}
        </section>
      </div>

      {showSetup && <SetupPanel setup={setup} onChange={() => fetch("/api/3d/setup").then((r) => r.json()).then(setSetup)} />}

      {/* Histórico */}
      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {rows.map((r) => (
          <button key={r.id} onClick={() => setSelected(r.id)} className={`card overflow-hidden text-left ${selected === r.id ? "ring-2 ring-blue-500" : ""}`}>
            <div className="aspect-square bg-blue-50">
              {r.image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={r.image_url} alt="" className="h-full w-full object-cover" />
              )}
            </div>
            <div className="space-y-1 p-2 text-xs">
              <Badge row={r} />
              <p className="text-blue-900/60">
                {r.provider === "fal" ? "fal" : "minha GPU"} · US$ {Number(r.cost_usd).toFixed(3)}
              </p>
            </div>
          </button>
        ))}
      </section>
    </div>
  );
}

function totalSeconds(r: Row): number {
  if (r.provider === "runpod" && r.exec_ms != null) return ((r.queue_ms ?? 0) + r.exec_ms) / 1000;
  const end = r.finished_at ? new Date(r.finished_at).getTime() : Date.now();
  return (end - new Date(r.created_at).getTime()) / 1000;
}

function Badge({ row }: { row: Row }) {
  const map: Record<string, [string, string]> = {
    queued: ["na fila", "bg-blue-50 text-blue-700"],
    running: ["gerando", "bg-sky-100 text-sky-700 animate-pulse"],
    done: ["pronto", "bg-emerald-100 text-emerald-700"],
    failed: ["falhou", "bg-red-100 text-red-700"],
  };
  const [t, c] = map[row.status] ?? [row.status, "bg-blue-50"];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c}`}>{t}</span>;
}

function ProviderCard(p: { on: boolean; onClick: () => void; title: string; hint: string; price: string }) {
  return (
    <button
      onClick={p.onClick}
      className={`rounded-xl border p-3 text-left transition ${p.on ? "border-blue-600 bg-blue-50 ring-2 ring-blue-200" : "border-blue-100 bg-white hover:border-blue-300"}`}
    >
      <div className="text-sm font-bold text-blue-950">{p.title}</div>
      <div className="text-xs text-blue-900/60">{p.hint}</div>
      <div className="mt-1 text-xs font-semibold text-blue-700">{p.price}</div>
    </button>
  );
}

function SetupPanel({ setup, onChange }: { setup: Setup | null; onChange: () => void }) {
  const [wf, setWf] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [job, setJob] = useState<{ id: string; label: string } | null>(null);
  const [jobResult, setJobResult] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const poll = useCallback((id: string) => {
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(async () => {
      const s = await fetch(`/api/3d/setup?job=${id}`).then((r) => r.json());
      setJobResult(`${s.status ?? ""} ${s.output ? JSON.stringify(s.output, null, 1) : s.error ?? ""}`.slice(0, 3000));
      if (["COMPLETED", "FAILED", "CANCELLED", "TIMED_OUT"].includes(s.status) && timer.current) clearInterval(timer.current);
    }, 5000);
  }, []);
  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);

  async function act(action: "workflow" | "download" | "list", label?: string) {
    setMsg(null);
    const r = await fetch("/api/3d/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, workflow: wf }) });
    const d = await r.json();
    if (d.error) return setMsg(d.error);
    if (action === "workflow") {
      setMsg(`Workflow salvo (${d.nodes} nós).`);
      onChange();
    } else {
      setJob({ id: d.job, label: label ?? action });
      setJobResult("IN_QUEUE");
      poll(d.job);
    }
  }

  return (
    <section className="card mt-6 space-y-4 p-6 text-sm">
      <h2 className="text-lg font-bold text-blue-950">⚙ Minha GPU (RunPod Serverless)</h2>
      <ol className="list-decimal space-y-1 pl-5 text-blue-950/80">
        <li>
          Endpoint e chave no Vercel: <b>{setup?.runpodConfigured ? "✓ configurados" : "faltando (RUNPOD_API_KEY e RUNPOD_3D_ENDPOINT_ID)"}</b>
        </li>
        <li>
          Baixar os modelos (~14 GB) para o disco de rede — roda uma vez, leva uns 5–10 min de GPU (≈ US$ 0,30):{" "}
          <button className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-bold text-white" onClick={() => act("download", "Baixando modelos")}>
            Baixar modelos
          </button>{" "}
          <button className="rounded-lg border border-blue-300 px-3 py-1 text-xs text-blue-800" onClick={() => act("list", "Listando modelos")}>
            Ver o que já tem
          </button>
        </li>
        <li>
          Workflow do ComfyUI: <b>{setup?.workflowCustom ? "✓ personalizado" : "✓ padrão (TRELLIS.2)"}</b> — opcional: cole outro em formato <b>API</b> para trocar
          <textarea className="input mt-2 min-h-28 font-mono text-xs" value={wf} onChange={(e) => setWf(e.target.value)} placeholder='Cole aqui o JSON do "Export (API)"' />
          <button className="mt-2 rounded-lg bg-blue-600 px-3 py-1 text-xs font-bold text-white" onClick={() => act("workflow")}>
            Salvar workflow
          </button>
        </li>
      </ol>
      {msg && <p className="rounded-lg bg-blue-50 p-3">{msg}</p>}
      {job && (
        <div className="rounded-lg bg-blue-50 p-3">
          <p className="font-semibold">{job.label}…</p>
          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap text-xs">{jobResult}</pre>
        </div>
      )}
    </section>
  );
}
