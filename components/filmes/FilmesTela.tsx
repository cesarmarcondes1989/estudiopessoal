"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Player } from "@remotion/player";
import Filme from "./Filme";
import { FPS, TAMANHO, duracaoFrames, type Cena, type Formato, type Roteiro } from "@/lib/filmes/tipos";
import { ajustarFilme, apagarFilme, criarFilme, guardarMp4, linksDasFotos, salvarRoteiro } from "@/app/(studio)/filmes/actions";
import { garantirPastas } from "@/app/(studio)/drive/actions";
import { put } from "@/components/drive/enviar";

export type Projeto = { id: string; pedido: string; formato: Formato; roteiro: Roteiro | null; status: "roteirizando" | "pronto" | "erro"; erro: string | null; arquivo_id: string | null; criado_em: string };

const EXEMPLOS = ["Um vídeo de tudo que vivi com a minha mulher", "As fotos de San Andreas, com os melhores momentos", "Meu ano de pedal: os maiores pedais com o traçado e os números do Strava", "Retrospectiva dos últimos 3 meses"];
const dataBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Sao_Paulo" });
const seg = (r: Roteiro) => Math.round(duracaoFrames(r) / FPS);
const resumo = (r: Roteiro) => { const f = r.cenas.filter((c) => c.tipo === "foto").length, p = r.cenas.filter((c) => c.tipo === "pedal").length; return [f && `${f} fotos`, p && `${p} pedais`].filter(Boolean).join(" · ") || "só cartões"; };
const nomeArquivo = (t: string) => `${t.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w -]+/g, "").trim().slice(0, 60) || "filme"}.mp4`;

export default function FilmesTela({ projetos, semTabela, fotos, podeDrive }: { projetos: Projeto[]; semTabela: boolean; fotos: number; podeDrive: boolean }) {
  const router = useRouter();
  const [pend, start] = useTransition();
  const [pedido, setPedido] = useState("");
  const [formato, setFormato] = useState<Formato>("vertical");
  const [msg, setMsg] = useState<string | null>(null);
  const [abertoId, setAbertoId] = useState<string | null>(projetos.find((p) => p.status === "pronto")?.id ?? null);
  const aberto = projetos.find((p) => p.id === abertoId) ?? null;

  if (semTabela) return <div className="card"><div className="card-t">Falta um passo</div><p className="note">Rode a migração <b>0015_filmes.sql</b> no SQL Editor do Supabase e recarregue a página.</p></div>;

  const criar = () => start(async () => {
    setMsg(null);
    const r = await criarFilme({ pedido, formato });
    if (!r.ok) { setMsg(`Não deu para montar: ${r.erro}`); router.refresh(); return; }
    setPedido(""); setAbertoId(r.id); router.refresh();
  });

  return (
    <div className="grid gap-3.5">
      <div className="card">
        <div className="card-t">Novo filme</div>
        {fotos === 0 && <p className="note mb-2">Seu Drive ainda não tem fotos analisadas. Suba fotos no Drive primeiro: a IA usa as descrições delas para escolher as cenas.</p>}
        <textarea className="in min-h-[80px] mb-2" value={pedido} onChange={(e) => setPedido(e.target.value)} maxLength={600}
          placeholder="ex: um vídeo das nossas viagens de 2026, terminando com a foto do pôr do sol" />
        <div className="flex gap-1.5 flex-wrap mb-3">{EXEMPLOS.map((e) => <button key={e} className="chip" onClick={() => setPedido(e)}>{e}</button>)}</div>
        <div className="flex gap-2 flex-wrap items-center">
          <button className={`chip ${formato === "vertical" ? "chip-on" : ""}`} onClick={() => setFormato("vertical")}>📱 Vertical 9:16</button>
          <button className={`chip ${formato === "horizontal" ? "chip-on" : ""}`} onClick={() => setFormato("horizontal")}>🖥️ Horizontal 16:9</button>
          <div className="flex-1" />
          <button className="btn" disabled={pend || pedido.trim().length < 3} onClick={criar}>{pend ? "A IA está escolhendo as fotos…" : "Criar filme"}</button>
        </div>
        {pend && <p className="note mt-2">Leva de 1 a 3 minutos: ela procura no Drive, escolhe as melhores e escreve as legendas.</p>}
        {msg && <p className="note mt-2">{msg}</p>}
      </div>

      {aberto?.roteiro && <Editor key={aberto.id + aberto.criado_em + JSON.stringify(aberto.roteiro).length} projeto={aberto as Projeto & { roteiro: Roteiro }} podeDrive={podeDrive} />}

      {projetos.length > 0 && (
        <div className="card">
          <div className="card-t">Seus filmes</div>
          <div className="grid gap-2">
            {projetos.map((p) => (
              <div key={p.id} className={`row !items-start rounded-xl p-2 ${p.id === abertoId ? "bg-white/5" : ""}`}>
                <button className="flex-1 text-left" onClick={() => p.roteiro && setAbertoId(p.id)} disabled={!p.roteiro}>
                  <div className="font-semibold">{p.roteiro?.titulo ?? p.pedido}</div>
                  <div className="note text-[13px]">
                    {dataBR(p.criado_em)} · {p.formato === "vertical" ? "vertical" : "horizontal"}
                    {p.roteiro && ` · ${resumo(p.roteiro)} · ${seg(p.roteiro)} s`}
                    {p.arquivo_id && " · MP4 no Drive"}
                    {p.status === "roteirizando" && " · montando…"}
                    {p.status === "erro" && ` · erro: ${p.erro ?? "falhou"}`}
                  </div>
                </button>
                <button className="btn-g !min-h-[32px] !py-1 text-sm" disabled={pend} onClick={() => { if (confirm("Apagar este filme? (o MP4 no Drive continua lá)")) start(async () => { await apagarFilme(p.id); if (p.id === abertoId) setAbertoId(null); router.refresh(); }); }}>Apagar</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Editor({ projeto, podeDrive }: { projeto: Projeto & { roteiro: Roteiro }; podeDrive: boolean }) {
  const router = useRouter();
  const [pend, start] = useTransition();
  const [r, setR] = useState<Roteiro>(projeto.roteiro);
  const [urls, setUrls] = useState<Record<string, string> | null>(null);
  const [mudou, setMudou] = useState(false);
  const [ajuste, setAjuste] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [render, setRender] = useState<{ fase: string; p: number } | null>(null);
  const [mp4, setMp4] = useState<string | null>(null);
  const { width, height } = TAMANHO[projeto.formato];

  useEffect(() => {
    let vivo = true;
    linksDasFotos(projeto.roteiro.cenas.flatMap((c) => (c.tipo === "foto" ? [c.arquivo_id] : []))).then((u) => vivo && setUrls(u)).catch(() => vivo && setUrls({}));
    return () => { vivo = false; };
  }, [projeto.roteiro]);
  useEffect(() => () => { if (mp4) URL.revokeObjectURL(mp4); }, [mp4]);

  const mudar = (novo: Roteiro) => { setR(novo); setMudou(true); };
  const cena = (i: number, c: Partial<Cena>) => mudar({ ...r, cenas: r.cenas.map((x, k) => (k === i ? ({ ...x, ...c } as Cena) : x)) });
  const mover = (i: number, d: -1 | 1) => { const c = [...r.cenas]; const j = i + d; if (j < 0 || j >= c.length) return; [c[i], c[j]] = [c[j], c[i]]; mudar({ ...r, cenas: c }); };
  const tirar = (i: number) => r.cenas.length > 2 && mudar({ ...r, cenas: r.cenas.filter((_, k) => k !== i) });

  const salvar = () => start(async () => { try { await salvarRoteiro(projeto.id, r); setMudou(false); setMsg("Alterações salvas."); router.refresh(); } catch (e) { setMsg(`Não salvou: ${(e as Error).message}`); } });
  const pedirAjuste = () => start(async () => {
    setMsg(null);
    const x = await ajustarFilme(projeto.id, ajuste);
    if (!x.ok) { setMsg(`Não deu: ${x.erro}`); return; }
    setAjuste(""); router.refresh();
  });

  async function gerar() {
    if (!urls) return;
    setMsg(null); setMp4(null);
    try {
      const { canRenderMediaOnWeb, renderMediaOnWeb } = await import("@remotion/web-renderer");
      const pode = await canRenderMediaOnWeb({ width, height, container: "mp4", videoCodec: "h264", muted: true });
      if (!pode.canRender) throw new Error(pode.issues.map((i) => i.message).join(" ") || "este navegador não consegue gerar vídeo. Use o Chrome ou o Safari atualizados.");
      setRender({ fase: "Gerando o vídeo", p: 0 });
      const res = await renderMediaOnWeb({
        composition: { component: Filme, id: "filme", width, height, fps: FPS, durationInFrames: duracaoFrames(r), defaultProps: { roteiro: r, urls } },
        inputProps: { roteiro: r, urls }, container: "mp4", videoCodec: "h264", muted: true, licenseKey: "free-license",
        onProgress: (x) => setRender({ fase: "Gerando o vídeo", p: x.progress }),
      });
      const blob = await res.getBlob();
      setMp4(URL.createObjectURL(blob));
      if (podeDrive) {
        setRender({ fase: "Guardando no Drive", p: 0 });
        const mapa = await garantirPastas(["Filmes"], null);
        const resp = await fetch("/api/drive/upload", { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ nome: nomeArquivo(r.titulo), mime: "video/mp4", tamanho: blob.size, pasta_id: mapa["Filmes"], com_mini: false }) });
        const d = await resp.json();
        if (!resp.ok) throw new Error(d.erro);
        await put(d.url, blob, "video/mp4", (n) => setRender({ fase: "Guardando no Drive", p: n / blob.size }));
        await fetch("/api/drive/concluir", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: d.id, largura: width, altura: height }) });
        await guardarMp4(projeto.id, d.id);
        setMsg("Pronto! O MP4 está na pasta Filmes do Drive e para baixar aqui embaixo.");
        router.refresh();
      }
    } catch (e) {
      setMsg(`Não deu para gerar: ${(e as Error).message}`);
    } finally {
      setRender(null);
    }
  }

  const vertical = projeto.formato === "vertical";
  return (
    <div className="card">
      <div className="row !items-start mb-3">
        <div className="flex-1">
          <div className="card-t !mb-0.5">{r.titulo}</div>
          <div className="note text-[13px]">“{projeto.pedido}” · {resumo(r)} · {seg(r)} s</div>
        </div>
      </div>
      <div className={`grid gap-4 ${vertical ? "md:grid-cols-[minmax(0,340px)_1fr]" : ""}`}>
        <div>
          <div className="rounded-xl overflow-hidden bg-black" style={{ aspectRatio: `${width} / ${height}` }}>
            {urls ? (
              <Player component={Filme} inputProps={{ roteiro: r, urls }} durationInFrames={duracaoFrames(r)} fps={FPS} compositionWidth={width} compositionHeight={height}
                style={{ width: "100%", height: "100%" }} controls loop acknowledgeRemotionLicense />
            ) : <div className="h-full grid place-items-center note">Carregando as fotos…</div>}
          </div>
          <div className="flex gap-2 flex-wrap mt-3">
            <button className="btn" disabled={!urls || !!render || pend} onClick={gerar}>{render ? `${render.fase}… ${Math.round(render.p * 100)}%` : projeto.arquivo_id && !mudou ? "Gerar MP4 de novo" : "Gerar MP4"}</button>
            {mp4 && <a className="btn-g" href={mp4} download={nomeArquivo(r.titulo)}>Baixar MP4</a>}
          </div>
          {render && <p className="note mt-2 text-[13px]">Deixe esta aba aberta: o vídeo é montado aqui no seu navegador.</p>}
          {msg && <p className="note mt-2">{msg}</p>}
        </div>

        <div className="grid gap-3 content-start">
          <div className="flex gap-2">
            <input className="in" value={ajuste} onChange={(e) => setAjuste(e.target.value)} maxLength={400} placeholder="Pedir ajuste à IA: “mais curto”, “sem fotos de comida”…" onKeyDown={(e) => e.key === "Enter" && ajuste.trim().length > 1 && pedirAjuste()} />
            <button className="btn-g" disabled={pend || ajuste.trim().length < 2} onClick={pedirAjuste}>{pend ? "Ajustando…" : "Ajustar"}</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block note text-[13px]">Título<input className="in" value={r.titulo} maxLength={80} onChange={(e) => mudar({ ...r, titulo: e.target.value })} /></label>
            <label className="block note text-[13px]">Subtítulo<input className="in" value={r.subtitulo ?? ""} maxLength={120} onChange={(e) => mudar({ ...r, subtitulo: e.target.value || null })} /></label>
            <label className="block note text-[13px]">Frase final<input className="in" value={r.encerramento ?? ""} maxLength={120} onChange={(e) => mudar({ ...r, encerramento: e.target.value || null })} /></label>
            <label className="block note text-[13px]">Cor de destaque<input type="color" className="in !p-1 h-[42px]" value={r.cor} onChange={(e) => mudar({ ...r, cor: e.target.value })} /></label>
          </div>
          <div className="grid gap-1.5 max-h-[520px] overflow-y-auto pr-1">
            {r.cenas.map((c, i) => (
              <div key={i} className="flex gap-2 items-center rounded-lg bg-white/5 p-1.5">
                {c.tipo === "foto"
                  ? (urls?.[c.arquivo_id] ? <img src={urls[c.arquivo_id]} alt="" className="w-12 h-12 rounded-md object-cover shrink-0" /> : <div className="w-12 h-12 rounded-md bg-white/10 shrink-0" />)
                  : <div className="w-12 h-12 rounded-md shrink-0 grid place-items-center text-[11px] font-bold" style={{ background: r.cor, color: "#0b1430" }}>{c.tipo === "numero" ? "123" : c.tipo === "pedal" ? "🚴" : "Aa"}</div>}
                <div className="flex-1 min-w-0">
                  {c.tipo === "foto" && <input className="in !min-h-[34px] !py-1 text-sm" value={c.legenda ?? ""} maxLength={120} placeholder="sem legenda" onChange={(e) => cena(i, { legenda: e.target.value || null })} />}
                  {c.tipo === "pedal" && <input className="in !min-h-[34px] !py-1 text-sm" value={c.legenda ?? ""} maxLength={120} placeholder={`${c.nome} · ${String(c.km).replace(".", ",")} km`} onChange={(e) => cena(i, { legenda: e.target.value || null })} />}
                  {c.tipo === "titulo" && <input className="in !min-h-[34px] !py-1 text-sm" value={c.texto} maxLength={80} onChange={(e) => cena(i, { texto: e.target.value })} />}
                  {c.tipo === "numero" && <div className="flex gap-1"><input className="in !min-h-[34px] !py-1 text-sm !w-24" value={c.valor} maxLength={20} onChange={(e) => cena(i, { valor: e.target.value })} /><input className="in !min-h-[34px] !py-1 text-sm" value={c.rotulo} maxLength={80} onChange={(e) => cena(i, { rotulo: e.target.value })} /></div>}
                </div>
                <select className="in !w-auto !min-h-[34px] !py-1 text-sm" value={c.segundos} aria-label="Segundos" onChange={(e) => cena(i, { segundos: Number(e.target.value) })}>
                  {[...new Set([2, 2.5, 3, 3.5, 4, 5, 6, c.segundos])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{String(s).replace(".", ",")} s</option>)}
                </select>
                <div className="flex flex-col">
                  <button className="text-xs px-1 disabled:opacity-30" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Subir">▲</button>
                  <button className="text-xs px-1 disabled:opacity-30" disabled={i === r.cenas.length - 1} onClick={() => mover(i, 1)} aria-label="Descer">▼</button>
                </div>
                <button className="text-sm px-1.5 opacity-70 hover:opacity-100" onClick={() => tirar(i)} aria-label="Tirar cena">✕</button>
              </div>
            ))}
          </div>
          {mudou && <div><button className="btn" disabled={pend} onClick={salvar}>Salvar alterações</button></div>}
        </div>
      </div>
    </div>
  );
}
