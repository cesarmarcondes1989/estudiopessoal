"use client";
import { useEffect, useState } from "react";
import Head from "@/components/Head";
import { supabaseBrowser } from "@/lib/supabase/client";

type Img = { id: string; prompt: string; modelo: string; formato: string; status: string; urls: string[]; cost_usd: number; error: string | null; created_at: string };
const MODELOS = [
  { id: "nano", nome: "Nano Banana Pro", dica: "melhor qualidade, aceita referência · ~US$ 0,15/img" },
  { id: "flux", nome: "FLUX schnell", dica: "rápido e barato · ~US$ 0,003/img" },
];
const FORMATOS = ["1:1", "9:16", "16:9", "4:3", "3:4"];

export default function Imagens() {
  const [prompt, setPrompt] = useState("");
  const [modelo, setModelo] = useState("nano");
  const [formato, setFormato] = useState("1:1");
  const [variacoes, setVariacoes] = useState(4);
  const [refs, setRefs] = useState<string[]>([]);
  const [lista, setLista] = useState<Img[]>([]);
  const [gerando, setGerando] = useState(false);
  const [subindo, setSubindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);

  const carregar = () => fetch("/api/imagem").then((r) => r.json()).then((d) => Array.isArray(d) && setLista(d));
  useEffect(() => { carregar(); }, []);

  async function subirReferencia(file: File) {
    setSubindo(true); setErro(null);
    try {
      const up = await fetch("/api/3d/upload", { method: "POST", body: JSON.stringify({ filename: file.name }) }).then((r) => r.json());
      if (up.error) throw new Error(up.error);
      const { error } = await supabaseBrowser().storage.from("midia").uploadToSignedUrl(up.path, up.token, file, { contentType: file.type });
      if (error) throw new Error(error.message);
      setRefs((r) => [...r, up.publicUrl].slice(0, 4));
    } catch (e) { setErro("Não consegui subir a referência: " + (e as Error).message); }
    finally { setSubindo(false); }
  }

  async function gerar() {
    if (!prompt.trim()) return;
    setGerando(true); setErro(null);
    try {
      const r = await fetch("/api/imagem", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt, modelo, formato, variacoes, referencias: modelo === "nano" ? refs : [] }) });
      const d = await r.json();
      if (d.error) setErro(d.error);
      await carregar();
    } catch { setErro("Falha de conexão. Tente de novo."); }
    finally { setGerando(false); }
  }

  const custo = (modelo === "nano" ? 0.15 : 0.003) * variacoes;
  return (
    <>
      <Head titulo="Imagens" sub="Texto ou referência vira imagem. Tudo fica guardado e pode ser usado no vídeo, no 3D ou num slide." />
      <div className="grid gap-3.5 lg:grid-cols-[1fr_1.4fr]">
        <div className="card">
          <div className="card-t">Gerar</div>
          <label className="lbl" htmlFor="prompt">Descreva a imagem</label>
          <textarea id="prompt" className="in min-h-28" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={2000}
            placeholder="ex: robozinho azul olhando um avião de papel, luz de fim de tarde, estilo animação 3D" />
          <label className="lbl">Modelo</label>
          <div className="grid gap-2 sm:grid-cols-2">
            {MODELOS.map((m) => (
              <button key={m.id} className={`chip !rounded-xl text-left !p-3 ${modelo === m.id ? "chip-on" : ""}`} onClick={() => setModelo(m.id)}>
                <b>{m.nome}</b><br /><span className="text-xs">{m.dica}</span>
              </button>
            ))}
          </div>
          <label className="lbl">Formato</label>
          <div className="flex gap-1.5 flex-wrap">{FORMATOS.map((f) => <button key={f} className={`chip ${formato === f ? "chip-on" : ""}`} onClick={() => setFormato(f)}>{f}</button>)}</div>
          <label className="lbl">Variações</label>
          <div className="flex gap-1.5">{[1, 4].map((v) => <button key={v} className={`chip ${variacoes === v ? "chip-on" : ""}`} onClick={() => setVariacoes(v)}>{v}</button>)}</div>
          {modelo === "nano" && (
            <>
              <label className="lbl">Referências (opcional, até 4)</label>
              <div className="flex gap-2 flex-wrap items-center">
                {refs.map((u) => (
                  <button key={u} title="Remover" onClick={() => setRefs((r) => r.filter((x) => x !== u))} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={u} alt="" className="w-14 h-14 rounded-lg object-cover" />
                  </button>
                ))}
                {refs.length < 4 && (
                  <label className="btn-g cursor-pointer text-sm">{subindo ? "Enviando…" : "+ Referência"}
                    <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && subirReferencia(e.target.files[0])} />
                  </label>
                )}
              </div>
            </>
          )}
          <div className="flex gap-3 items-center mt-4 flex-wrap">
            <button className="btn" onClick={gerar} disabled={gerando || !prompt.trim()}>{gerando ? "Gerando…" : `Gerar ${variacoes} ${variacoes === 1 ? "imagem" : "imagens"}`}</button>
            <span className="note">~US$ {custo.toFixed(custo < 0.1 ? 3 : 2).replace(".", ",")}</span>
          </div>
          {erro && <p className="note dn mt-3">{erro}</p>}
        </div>

        <div className="card">
          <div className="card-t">Geradas <small>{lista.length}</small></div>
          {!lista.length && <p className="note">As imagens que você gerar aparecem aqui.</p>}
          <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(140px,1fr))]">
            {lista.flatMap((im) => im.status === "done"
              ? im.urls.map((u, i) => (
                <button key={u} onClick={() => setAberta(u)} className="relative rounded-xl overflow-hidden aspect-square bg-bg3" title={im.prompt}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u} alt={im.prompt} className="w-full h-full object-cover" loading="lazy" />
                  {i === 0 && <span className="absolute left-1.5 bottom-1.5 tag !bg-bg/80">{im.modelo === "nano" ? "Nano" : "FLUX"} · {im.formato}</span>}
                </button>))
              : [<div key={im.id} className="rounded-xl aspect-square bg-bg3 grid place-items-center p-2 text-center note">{im.status === "running" ? "Gerando…" : "Falhou"}</div>])}
          </div>
        </div>
      </div>
      {aberta && (
        <div className="fixed inset-0 z-50 bg-black/80 grid place-items-center p-4" onClick={() => setAberta(null)}>
          <div className="max-w-4xl w-full" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={aberta} alt="" className="w-full max-h-[80vh] object-contain rounded-xl" />
            <div className="flex gap-2 mt-3 justify-end">
              <a className="btn" href={aberta} download target="_blank" rel="noopener noreferrer">Baixar</a>
              <button className="btn-g" onClick={() => setAberta(null)}>Fechar</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
