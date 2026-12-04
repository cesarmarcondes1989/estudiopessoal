"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { analisarDeNovo, apagarDeVez, editarArquivo, lixeira } from "@/app/(studio)/drive/actions";
import type { ArquivoTela, PastaTela } from "./DriveTela";
import TarefasDoArquivo from "./TarefasDoArquivo";
import { tamanhoBR, tipoDe } from "@/lib/drive/comum";

const lista = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// Visualizador: prévia grande + detalhes editáveis. Setas do teclado navegam, Esc fecha.
export default function Visualizador({ arquivo: a, pastas, caminhoDe, anterior, proximo, fechar }: {
  arquivo: ArquivoTela; pastas: PastaTela[]; caminhoDe: (id: string | null) => string;
  anterior: (() => void) | null; proximo: (() => void) | null; fechar: () => void;
}) {
  const router = useRouter();
  const [pend, start] = useTransition();
  const [nome, setNome] = useState(a.nome);
  const [descricao, setDescricao] = useState(a.descricao ?? "");
  const [tags, setTags] = useState(a.tags.join(", "));
  const [pessoas, setPessoas] = useState(a.pessoas.join(", "));
  const [venc, setVenc] = useState(a.vencimento ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const tipo = tipoDe(a.mime, a.nome);
  // "IA lendo…" há mais de 3 minutos: algo travou, deixa pedir de novo
  const [travado] = useState(() => a.status_ia === "pendente" && Date.now() - new Date(a.criado_em).getTime() > 3 * 60_000);
  const src = `/api/drive/arquivo/${a.id}`;
  const mudou = nome !== a.nome || descricao !== (a.descricao ?? "") || tags !== a.tags.join(", ") || pessoas !== a.pessoas.join(", ") || venc !== (a.vencimento ?? "");

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select")) return;
      if (e.key === "Escape") fechar();
      if (e.key === "ArrowLeft" && anterior) anterior();
      if (e.key === "ArrowRight" && proximo) proximo();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [anterior, proximo, fechar]);

  const agir = (f: () => Promise<void>, ok?: string, sair = false) => start(async () => {
    try { await f(); setMsg(ok ?? null); router.refresh(); if (sair) fechar(); } catch (e) { setMsg((e as Error).message || "Não deu certo."); }
  });
  const salvar = () => agir(() => editarArquivo(a.id, { nome: nome.trim(), descricao: descricao.trim() || null, tags: lista(tags), pessoas: lista(pessoas), vencimento: venc || null }), "Salvo.");

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex flex-col lg:flex-row" role="dialog" aria-modal="true" aria-label={a.nome}>
      <div className="relative flex-1 min-h-[45vh] flex items-center justify-center p-3" onClick={fechar}>
        <div onClick={(e) => e.stopPropagation()} className="max-w-full max-h-full flex items-center justify-center">
          {tipo === "foto" && (a.mini || a.mime !== "image/heic")
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={src} alt={a.descricao ?? a.nome} className="max-w-full max-h-[80vh] lg:max-h-[92vh] object-contain rounded-lg" />
            : tipo === "video" ? <video src={src} controls className="max-w-full max-h-[80vh] rounded-lg" />
            : a.mime === "application/pdf" ? <iframe src={src} title={a.nome} className="w-[min(900px,92vw)] h-[75vh] lg:h-[90vh] bg-white rounded-lg" />
            : <div className="card text-center"><p className="text-5xl mb-2" aria-hidden>📦</p><p>Sem prévia para este tipo de arquivo.</p><a className="btn inline-block mt-3" href={`${src}?baixar=1`}>Baixar</a></div>}
        </div>
        {anterior && <button className="absolute left-2 top-1/2 -translate-y-1/2 btn-g !rounded-full" onClick={(e) => { e.stopPropagation(); anterior(); }} aria-label="Anterior">‹</button>}
        {proximo && <button className="absolute right-2 top-1/2 -translate-y-1/2 btn-g !rounded-full" onClick={(e) => { e.stopPropagation(); proximo(); }} aria-label="Próximo">›</button>}
      </div>

      <aside className="bg-bg2 border-t lg:border-t-0 lg:border-l border-line w-full lg:w-[380px] max-h-[55vh] lg:max-h-none overflow-y-auto p-4">
        <div className="flex items-center gap-2 mb-3">
          <button className="text-yel text-xl" aria-label={a.favorito ? "Tirar dos favoritos" : "Favoritar"} onClick={() => agir(() => editarArquivo(a.id, { favorito: !a.favorito }))}>{a.favorito ? "★" : "☆"}</button>
          <span className="note flex-1 truncate">{caminhoDe(a.pasta_id)}</span>
          <button className="btn-g !min-h-[36px] !py-1" onClick={fechar} aria-label="Fechar">✕</button>
        </div>

        {!a.lixeira_em && <TarefasDoArquivo arquivoId={a.id} />}

        <label className="lbl">Nome</label>
        <input className="in mb-3" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={250} />

        <label className="lbl">Descrição {a.status_ia === "pendente" ? "· IA lendo…" : a.status_ia === "erro" ? "· a IA não conseguiu ler" : a.status_ia === "desligada" ? "· sem IA" : "· pela IA, pode editar"}</label>
        <textarea className="in mb-3 min-h-[90px]" value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={2000} />

        <label className="lbl">Etiquetas (separe por vírgula)</label>
        <input className="in mb-3" value={tags} onChange={(e) => setTags(e.target.value)} />

        <label className="lbl">Quem aparece (separe por vírgula)</label>
        <input className="in mb-3" value={pessoas} onChange={(e) => setPessoas(e.target.value)} placeholder="ex: Ana, Pedro" />

        {(tipo === "documento" || a.vencimento || a.doc_tipo) && (<>
          <label className="lbl">Vence em {a.doc_tipo ? `· ${a.doc_tipo}` : ""}</label>
          <input type="date" className="in mb-3" value={venc} onChange={(e) => setVenc(e.target.value)} />
        </>)}

        {mudou && <button className="btn w-full mb-3" disabled={pend} onClick={salvar}>{pend ? "Salvando…" : "Salvar alterações"}</button>}
        {msg && <p className={`note mb-2 ${msg === "Salvo." ? "up" : "dn"}`}>{msg}</p>}

        <div className="note grid gap-0.5 mb-3">
          <span>{tamanhoBR(a.tamanho)}{a.largura && a.altura ? ` · ${a.largura}×${a.altura}` : ""}</span>
          {a.tirada_em && <span>Foto de {dataHora(a.tirada_em)}</span>}
          {a.lat != null && a.lng != null && (
            <a className="hover:text-teal" href={`https://www.openstreetmap.org/?mlat=${a.lat}&mlon=${a.lng}#map=15/${a.lat}/${a.lng}`} target="_blank" rel="noreferrer">📍 {a.lugar || `${a.lat.toFixed(4)}, ${a.lng.toFixed(4)}`}</a>
          )}
          <span>Enviado em {dataHora(a.criado_em)}</span>
        </div>

        <label className="lbl">Mover para</label>
        <select className="in mb-3" value={a.pasta_id ?? "raiz"} onChange={(e) => agir(() => editarArquivo(a.id, { pasta_id: e.target.value === "raiz" ? null : e.target.value }), "Movido.")}>
          <option value="raiz">Drive (início)</option>
          {pastas.map((p) => <option key={p.id} value={p.id}>{caminhoDe(p.id)}</option>)}
        </select>

        <div className="flex gap-2 flex-wrap">
          <a className="btn-g" href={`${src}?baixar=1`}>Baixar</a>
          {(tipo === "foto" || a.mime === "application/pdf") && (a.status_ia !== "pendente" || travado) && (
            <button className="btn-g" disabled={pend} onClick={() => agir(() => analisarDeNovo(a.id), "A IA vai ler de novo.")}>Ler de novo com IA</button>
          )}
          {a.lixeira_em ? (<>
            <button className="btn-g" disabled={pend} onClick={() => agir(() => lixeira([a.id], false), undefined, true)}>Restaurar</button>
            <button className="btn-g dn" disabled={pend} onClick={() => { if (confirm("Apagar este arquivo para sempre?")) agir(() => apagarDeVez([a.id]), undefined, true); }}>Apagar de vez</button>
          </>) : (
            <button className="btn-g" disabled={pend} onClick={() => agir(() => lixeira([a.id], true), undefined, true)}>Lixeira</button>
          )}
        </div>
      </aside>
    </div>
  );
}
