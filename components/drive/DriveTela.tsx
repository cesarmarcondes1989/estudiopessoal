"use client";
import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { alternarIaPasta, apagarDeVez, apagarPasta, criarPasta, editarArquivo, lixeira, moverArquivos, renomearPasta } from "@/app/(studio)/drive/actions";
import { enviarArquivos, type Progresso } from "./enviar";
import Visualizador from "./Visualizador";
import dynamic from "next/dynamic";
const MapaFotos = dynamic(() => import("./MapaFotos"), { ssr: false, loading: () => <div className="card note">Abrindo o mapa…</div> });
import { tamanhoBR, tipoDe } from "@/lib/drive/comum";

export type PastaTela = { id: string; nome: string; pai_id: string | null; ia_ativa: boolean };
export type ArquivoTela = {
  id: string; nome: string; mime: string; tamanho: number; mini: string | null; largura: number | null; altura: number | null;
  tirada_em: string | null; status_ia: string; descricao: string | null; tags: string[]; pessoas: string[]; doc_tipo: string | null;
  vencimento: string | null; favorito: boolean; lixeira_em: string | null; pasta_id: string | null; criado_em: string;
  lat?: number | null; lng?: number | null; lugar?: string | null;
};
export type DadosMapa = { pontos: [string, number, number, string | null][]; semLugar: number; temLugar: boolean };

const ABAS: [string, string][] = [["tudo", "Pastas"], ["fotos", "Fotos e vídeos"], ["documentos", "Documentos"], ["vencimentos", "Vencimentos"], ["favoritos", "Favoritos"], ["mapa", "Mapa"], ["lixeira", "Lixeira"]];
const TIPO_ARRASTE = "application/x-estudio-arquivos";
const ICONE: Record<string, string> = { foto: "🖼", video: "🎬", documento: "📄", outro: "📦" };
const dataBR = (iso: string) => new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });

export default function DriveTela({ pastas, pastaAtual, arquivos, ver, q, entendido, podeSubir, mapa }: {
  pastas: PastaTela[]; pastaAtual: string | null; arquivos: ArquivoTela[]; ver: string; q: string; entendido: string | null; podeSubir: boolean; mapa?: DadosMapa | null;
}) {
  const router = useRouter();
  const [busca, setBusca] = useState(q);
  const [aberto, setAberto] = useState<number | null>(null);
  const [selecionando, setSelecionando] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [envio, setEnvio] = useState<Progresso | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [pend, start] = useTransition();
  const inArq = useRef<HTMLInputElement>(null), inPasta = useRef<HTMLInputElement>(null);
  const [alvo, setAlvo] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined), segurou = useRef(false);
  const [favs, mudarFav] = useOptimistic(
    Object.fromEntries(arquivos.map((a) => [a.id, a.favorito])) as Record<string, boolean>,
    (s: Record<string, boolean>, m: { id: string; v: boolean }) => ({ ...s, [m.id]: m.v }),
  );
  // qualquer pasta (ou o "Drive" da trilha) pode receber fotos arrastadas
  const soltarEm = (destino: string | null, chave: string) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(TIPO_ARRASTE)) { e.preventDefault(); e.stopPropagation(); setAlvo(chave); } },
    onDragLeave: () => setAlvo(null),
    onDrop: (e: React.DragEvent) => { const ids = e.dataTransfer.getData(TIPO_ARRASTE); if (!ids) return; e.preventDefault(); e.stopPropagation(); setAlvo(null); emLote(() => moverArquivos(ids.split(","), destino)); },
  });
  const favoritar = (id: string) => start(async () => { const v = !favs[id]; mudarFav({ id, v }); try { await editarArquivo(id, { favorito: v }); } catch { alert("Não consegui favoritar agora."); } router.refresh(); });

  const filhas = useMemo(() => (ver === "tudo" && !q ? pastas.filter((p) => p.pai_id === pastaAtual) : []), [pastas, pastaAtual, ver, q]);
  const trilha = useMemo(() => {
    const out: PastaTela[] = []; let id = pastaAtual;
    while (id) { const p = pastas.find((x) => x.id === id); if (!p) break; out.unshift(p); id = p.pai_id; }
    return out;
  }, [pastas, pastaAtual]);
  const atual = trilha.at(-1);
  const caminhoDe = (id: string | null) => { const n: string[] = []; let x = id; while (x) { const p = pastas.find((y) => y.id === x); if (!p) break; n.unshift(p.nome); x = p.pai_id; } return n.join(" / ") || "Início"; };

  // enquanto a IA lê algum arquivo da tela, atualiza sozinho
  const lendo = arquivos.some((a) => a.status_ia === "pendente");
  useEffect(() => {
    if (!lendo) return;
    const t = setInterval(() => router.refresh(), 6000);
    return () => clearInterval(t);
  }, [lendo, router]);

  async function subir(files: File[]) {
    if (!files.length || !podeSubir) return;
    await enviarArquivos(files, pastaAtual, setEnvio);
    router.refresh();
  }
  const irPara = (params: Record<string, string | null>) => {
    const u = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v && u.set(k, v));
    router.push(`/drive${u.size ? "?" + u : ""}`);
  };
  const alternarSel = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const emLote = (f: () => Promise<void>) => start(async () => {
    try { await f(); setSel(new Set()); setSelecionando(false); }
    catch { alert("Não deu certo agora. Tente de novo."); }
    router.refresh();
  });

  return (
    <div
      onDragOver={(e) => { if (podeSubir && ver === "tudo" && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setArrastando(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setArrastando(false); }}
      onDrop={(e) => { e.preventDefault(); setArrastando(false); if (ver === "tudo" && e.dataTransfer.files.length) subir([...e.dataTransfer.files]); }}
      className={arrastando ? "outline-2 outline-dashed outline-teal rounded-[14px]" : ""}
    >
      <form className="flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); irPara({ q: busca.trim() || null }); }}>
        <input className="in" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Busque do seu jeito: “praia no fim de 2024”, “contrato do apartamento”…" aria-label="Buscar no Drive" />
        <button className="btn">Buscar</button>
      </form>

      <div className="flex gap-1.5 flex-wrap mb-3">
        {ABAS.map(([v, r]) => (
          <button key={v} className={`chip ${!q && ver === v ? "chip-on" : ""}`} onClick={() => irPara({ ver: v === "tudo" ? null : v })}>{r}</button>
        ))}
      </div>

      {q ? (
        <div className="flex items-center gap-3 mb-3 flex-wrap">
          <p className="note">{entendido ?? `Busca: “${q}”`} · {arquivos.length} resultado{arquivos.length === 1 ? "" : "s"}</p>
          <button className="note text-teal font-semibold" onClick={() => { setBusca(""); irPara({}); }}>limpar busca</button>
        </div>
      ) : ver === "tudo" && (
        <div className="flex items-center gap-2 flex-wrap mb-3">
          <nav className="flex items-center gap-1 flex-wrap text-[15px]" aria-label="Pastas">
            <button className={`hover:text-teal rounded px-1 ${atual ? "" : "font-bold"} ${alvo === "raiz" ? "ring-2 ring-teal" : ""}`} onClick={() => irPara({})} {...soltarEm(null, "raiz")}>Drive</button>
            {trilha.map((p, i) => <span key={p.id} className="flex items-center gap-1"><span className="text-mut">/</span>
              <button className={`hover:text-teal rounded px-1 ${i === trilha.length - 1 ? "font-bold" : ""} ${alvo === "t" + p.id ? "ring-2 ring-teal" : ""}`} onClick={() => irPara({ p: p.id })} {...soltarEm(p.id, "t" + p.id)}>{p.nome}</button></span>)}
          </nav>
          {atual && (
            <details className="relative">
              <summary className="note cursor-pointer list-none px-2">⋯</summary>
              <div className="absolute z-20 mt-1 bg-bg2 border border-line rounded-[10px] p-1.5 w-56 grid">
                <button className="text-left px-2.5 py-2 rounded-lg hover:bg-bg3" onClick={() => { const n = prompt("Novo nome da pasta", atual.nome); if (n?.trim()) start(async () => { await renomearPasta(atual.id, n); router.refresh(); }); }}>Renomear</button>
                <button className="text-left px-2.5 py-2 rounded-lg hover:bg-bg3" onClick={() => start(async () => { await alternarIaPasta(atual.id, !atual.ia_ativa); router.refresh(); })}>{atual.ia_ativa ? "Desligar a IA nesta pasta" : "Ligar a IA nesta pasta"}</button>
                <button className="text-left px-2.5 py-2 rounded-lg hover:bg-bg3 dn" onClick={() => { if (confirm(`Apagar a pasta “${atual.nome}”? Os arquivos dela vão para a lixeira.`)) start(async () => { await apagarPasta(atual.id); irPara({ p: atual.pai_id }); }); }}>Apagar pasta</button>
              </div>
            </details>
          )}
          {atual && !atual.ia_ativa && <span className="tag">IA desligada aqui</span>}
          <div className="ml-auto flex gap-2 flex-wrap">
            <button className="btn-g" onClick={() => { const n = prompt("Nome da pasta"); if (n?.trim()) start(async () => { await criarPasta(n, pastaAtual); router.refresh(); }); }}>Nova pasta</button>
            <button className="btn-g" disabled={!podeSubir} onClick={() => inPasta.current?.click()}>Enviar pasta</button>
            <button className="btn" disabled={!podeSubir} onClick={() => inArq.current?.click()}>Enviar arquivos</button>
          </div>
          <input ref={inArq} type="file" multiple hidden onChange={(e) => { subir([...(e.target.files ?? [])]); e.target.value = ""; }} />
          <input ref={inPasta} type="file" multiple hidden {...{ webkitdirectory: "" }} onChange={(e) => { subir([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </div>
      )}

      {envio && (
        <div className="card mb-3" style={{ borderColor: "var(--color-teal)" }}>
          <div className="flex items-center gap-3 flex-wrap">
            <b>{envio.feitos < envio.total ? `Enviando ${envio.feitos + 1} de ${envio.total}` : `${envio.total} arquivo${envio.total > 1 ? "s" : ""} enviado${envio.total > 1 ? "s" : ""}`}</b>
            <span className="note">{tamanhoBR(envio.bytesEnviados)} de {tamanhoBR(envio.bytesTotal)}</span>
            {envio.feitos >= envio.total && <button className="note ml-auto" onClick={() => setEnvio(null)}>fechar</button>}
          </div>
          <div className="h-2 bg-bg3 rounded-full mt-2 overflow-hidden"><div className="h-full bg-teal transition-all" style={{ width: `${envio.bytesTotal ? (envio.bytesEnviados / envio.bytesTotal) * 100 : 0}%` }} /></div>
          {envio.atual && envio.feitos < envio.total && <p className="note mt-1 truncate">{envio.atual}</p>}
          {envio.erros.length > 0 && <p className="note dn mt-1">Não subiram: {envio.erros.slice(0, 5).join(", ")}{envio.erros.length > 5 ? "…" : ""}{envio.motivo ? ` (${envio.motivo})` : ""}</p>}
          {envio.feitos >= envio.total && envio.erros.length === 0 && <p className="note up mt-1">Pronto. A IA está lendo as fotos e documentos; a busca fica disponível em alguns segundos.</p>}
        </div>
      )}

      {(arquivos.length > 0) && (
        <div className={`flex items-center gap-2 mb-3 flex-wrap ${selecionando ? "sticky top-2 z-30 card !py-2.5 !px-3 shadow-lg" : ""}`}>
          {!selecionando ? (
            <>
              <button className="btn-g !min-h-[36px] !py-1 text-sm" onClick={() => { setSelecionando(true); setSel(new Set()); }}>Selecionar</button>
              <span className="note hidden sm:inline">ou arraste fotos para cima de uma pasta</span>
            </>
          ) : (
            <>
              <button className="btn-g !min-h-[36px] !py-1 text-sm" onClick={() => { setSelecionando(false); setSel(new Set()); }}>Cancelar</button>
              <button className="note hover:text-ink" onClick={() => setSel(sel.size === arquivos.length ? new Set() : new Set(arquivos.map((a) => a.id)))}>
                {sel.size === arquivos.length ? "desmarcar todos" : "selecionar todos"}
              </button>
              <b className="text-sm">{sel.size} selecionado{sel.size === 1 ? "" : "s"}</b>
              {sel.size > 0 && (ver === "lixeira" ? (
                <>
                  <button className="btn-g !min-h-[36px] !py-1 text-sm" disabled={pend} onClick={() => emLote(() => lixeira([...sel], false))}>Restaurar</button>
                  <button className="btn-g !min-h-[36px] !py-1 text-sm dn" disabled={pend} onClick={() => { if (confirm(`Apagar ${sel.size} arquivo(s) para sempre?`)) emLote(() => apagarDeVez([...sel])); }}>Apagar de vez</button>
                </>
              ) : (
                <>
                  <select className="in !w-auto !min-h-[36px] !py-1 text-sm" value="" onChange={(e) => {
                    const v = e.target.value;
                    if (v === "nova") { const n = prompt("Nome da nova pasta"); if (n?.trim()) emLote(async () => { const id = await criarPasta(n, pastaAtual); await moverArquivos([...sel], id); }); }
                    else if (v) emLote(() => moverArquivos([...sel], v === "raiz" ? null : v));
                  }} aria-label="Mover para">
                    <option value="" disabled>Mover para…</option>
                    <option value="nova">+ Nova pasta…</option>
                    <option value="raiz">Drive (início)</option>
                    {pastas.map((p) => <option key={p.id} value={p.id}>{caminhoDe(p.id)}</option>)}
                  </select>
                  <button className="btn-g !min-h-[36px] !py-1 text-sm" disabled={pend} onClick={() => emLote(async () => { await Promise.all([...sel].map((id) => editarArquivo(id, { favorito: true }))); })}>★ Favoritar</button>
                  <button className="btn-g !min-h-[36px] !py-1 text-sm" disabled={pend} onClick={() => emLote(() => lixeira([...sel], true))}>Lixeira</button>
                </>
              ))}
              {pend && <span className="note">salvando…</span>}
            </>
          )}
        </div>
      )}

      {filhas.length > 0 && (
        <div className="grid gap-2.5 mb-4 [grid-template-columns:repeat(auto-fill,minmax(160px,1fr))]">
          {filhas.map((p) => (
            <button key={p.id} className={`card !p-3 text-left hover:border-teal flex items-center gap-2.5 ${alvo === p.id ? "!border-teal ring-2 ring-teal" : ""}`} onClick={() => irPara({ p: p.id })}
              {...soltarEm(p.id, p.id)}>
              <span className="text-xl" aria-hidden>📁</span><span className="truncate font-semibold">{p.nome}</span>
            </button>
          ))}
        </div>
      )}

      {ver === "mapa" && !q ? (mapa && <MapaFotos dados={mapa} pastas={pastas} caminhoDe={caminhoDe} />) : arquivos.length > 0 ? (
        ver === "vencimentos" ? (
          <div className="card">
            {arquivos.map((a, i) => (
              <button key={a.id} className="row w-full text-left" onClick={() => setAberto(i)}>
                <span className="flex-1 min-w-0"><span className="block truncate font-semibold">{a.nome}</span><span className="note">{a.doc_tipo ?? "documento"}</span></span>
                <span className={`val ${a.vencimento! < new Date().toISOString().slice(0, 10) ? "dn" : ""}`}>vence {dataBR(a.vencimento!)}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(150px,1fr))]">
            {arquivos.map((a, i) => {
              const tipo = tipoDe(a.mime, a.nome);
              const marcado = sel.has(a.id);
              return (
                <div key={a.id} className={`group relative rounded-[12px] overflow-hidden border bg-bg2 ${marcado ? "border-teal ring-2 ring-teal" : "border-line hover:border-teal"}`}>
                  <button className="block w-full text-left select-none" onClick={() => { if (segurou.current) { segurou.current = false; return; } if (selecionando) alternarSel(a.id); else setAberto(i); }}
                    draggable={ver !== "lixeira"}
                    onDragStart={(e) => { const ids = sel.has(a.id) ? [...sel] : [a.id]; e.dataTransfer.setData(TIPO_ARRASTE, ids.join(",")); e.dataTransfer.effectAllowed = "move"; }}
                    onPointerDown={(e) => { if (e.pointerType !== "touch" || selecionando) return; clearTimeout(timer.current); timer.current = setTimeout(() => { segurou.current = true; setSelecionando(true); setSel(new Set([a.id])); navigator.vibrate?.(15); }, 450); }}
                    onPointerUp={() => clearTimeout(timer.current)} onPointerMove={() => clearTimeout(timer.current)} onPointerCancel={() => clearTimeout(timer.current)}
                    onContextMenu={(e) => { if (selecionando || segurou.current) e.preventDefault(); }}>
                    <div className="aspect-square bg-bg3 flex items-center justify-center overflow-hidden">
                      {a.mini
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={a.mini} alt={a.descricao ?? a.nome} loading="lazy" className="w-full h-full object-cover" />
                        : <span className="text-4xl" aria-hidden>{ICONE[tipo]}</span>}
                    </div>
                    <div className="p-2">
                      <div className="truncate text-[13px] font-semibold">{a.nome}</div>
                      <div className="note truncate">{a.status_ia === "pendente" ? "IA lendo…" : a.doc_tipo ?? (a.tirada_em ? dataBR(a.tirada_em) : tamanhoBR(a.tamanho))}</div>
                    </div>
                  </button>
                  {!selecionando && ver !== "lixeira" && (
                    <button onClick={() => favoritar(a.id)} aria-pressed={favs[a.id]} aria-label={favs[a.id] ? "Tirar dos favoritos" : "Favoritar"}
                      className={`absolute top-1.5 right-1.5 w-9 h-9 rounded-full flex items-center justify-center text-[20px] leading-none bg-black/45 backdrop-blur-sm transition-opacity ${favs[a.id] ? "text-yel opacity-100" : "text-white opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"}`}>
                      {favs[a.id] ? "★" : "☆"}
                    </button>
                  )}
                  {selecionando && <span className={`absolute top-1.5 left-1.5 w-5 h-5 rounded-full border-2 pointer-events-none ${marcado ? "bg-teal border-teal" : "bg-bg/70 border-ink"}`} />}
                </div>
              );
            })}
          </div>
        )
      ) : (
        !filhas.length && (
          <div className="card text-center py-10">
            <p className="text-[17px] font-semibold">{q ? "Nada encontrado." : ver === "lixeira" ? "A lixeira está vazia." : ver === "tudo" ? "Esta pasta está vazia." : "Nada por aqui ainda."}</p>
            {ver === "tudo" && !q && <p className="note mt-1">Arraste arquivos para cá ou use “Enviar arquivos”. Para trazer do Google Drive ou do iCloud, baixe a pasta no computador e use “Enviar pasta”.</p>}
          </div>
        )
      )}

      {aberto != null && arquivos[aberto] && (
        <Visualizador key={arquivos[aberto].id} arquivo={arquivos[aberto]} pastas={pastas} caminhoDe={caminhoDe}
          anterior={aberto > 0 ? () => setAberto(aberto - 1) : null}
          proximo={aberto < arquivos.length - 1 ? () => setAberto(aberto + 1) : null}
          fechar={() => setAberto(null)} />
      )}
    </div>
  );
}
