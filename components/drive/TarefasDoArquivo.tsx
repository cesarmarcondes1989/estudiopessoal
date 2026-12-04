"use client";
import { useEffect, useState, useTransition } from "react";
import { buscarTarefas, tarefasDoArquivo, vincularTarefa, type TarefaCurta } from "@/app/(studio)/drive/actions";

const dataBR = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });

// No visualizador: em quais tarefas este arquivo está, e atalho para ligar a uma tarefa
// (as 3 últimas criadas e abertas, ou procurando pelo título).
export default function TarefasDoArquivo({ arquivoId }: { arquivoId: string }) {
  const [vinculadas, setVinculadas] = useState<TarefaCurta[] | null>(null);
  const [recentes, setRecentes] = useState<TarefaCurta[]>([]);
  const [busca, setBusca] = useState("");
  const [resultado, setResultado] = useState<{ q: string; lista: TarefaCurta[] } | null>(null);
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pend, start] = useTransition();

  const carregar = () => tarefasDoArquivo(arquivoId).then((r) => { setVinculadas(r.vinculadas); setRecentes(r.recentes); }).catch(() => setVinculadas([]));
  useEffect(() => { carregar(); }, [arquivoId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const q = busca.trim();
    if (q.length < 2) return;
    const t = setTimeout(() => buscarTarefas(q).then((lista) => setResultado({ q, lista })).catch(() => setResultado({ q, lista: [] })), 250);
    return () => clearTimeout(t);
  }, [busca]);

  const ligar = (t: TarefaCurta, sim: boolean) => start(async () => {
    setErro(null);
    try { await vincularTarefa(arquivoId, t.id, sim); await carregar(); if (sim) { setAberto(false); setBusca(""); } }
    catch { setErro("Não deu certo agora. Tente de novo."); }
  });
  // só vale o resultado da busca que está digitada agora
  const achadas = busca.trim().length >= 2 && resultado?.q === busca.trim() ? resultado.lista : null;
  const ids = new Set((vinculadas ?? []).map((t) => t.id));
  const opcoes = (achadas ?? recentes).filter((t) => !ids.has(t.id));

  return (
    <div className="mb-3">
      <label className="lbl">Tarefas</label>
      {vinculadas === null ? <p className="note">carregando…</p> : (
        <>
          {vinculadas.length === 0 && !aberto && <p className="note mb-1.5">Não está em nenhuma tarefa.</p>}
          {vinculadas.map((t) => (
            <div key={t.id} className="flex items-center gap-2 py-1">
              <span className={`flex-1 truncate ${t.concluida ? "line-through opacity-60" : ""}`}>☑ {t.titulo}</span>
              {t.prazo && <span className="note">{dataBR(t.prazo)}</span>}
              <button className="note hover:text-ink" disabled={pend} onClick={() => ligar(t, false)} aria-label={`Tirar de ${t.titulo}`}>✕</button>
            </div>
          ))}
          {!aberto ? (
            <button className="btn-g !min-h-[36px] !py-1 text-sm mt-1" onClick={() => setAberto(true)}>+ Associar a uma tarefa</button>
          ) : (
            <div className="mt-1.5 p-2.5 rounded-[10px] bg-bg3">
              <input className="in !text-sm mb-2" autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar tarefa pelo nome…" aria-label="Procurar tarefa" />
              <p className="note mb-1">{achadas ? (opcoes.length ? "Encontradas" : "Nenhuma tarefa com esse nome") : "Últimas criadas"}</p>
              {opcoes.map((t) => (
                <button key={t.id} disabled={pend} onClick={() => ligar(t, true)}
                  className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg hover:bg-bg2">
                  <span className={`flex-1 truncate ${t.concluida ? "line-through opacity-60" : ""}`}>{t.titulo}</span>
                  {t.prazo && <span className="note">{dataBR(t.prazo)}</span>}
                </button>
              ))}
              {!achadas && !opcoes.length && <p className="note">Nenhuma tarefa aberta. Procure pelo nome acima.</p>}
              <button className="note mt-1 hover:text-ink" onClick={() => { setAberto(false); setBusca(""); }}>cancelar</button>
            </div>
          )}
        </>
      )}
      {erro && <p className="note dn mt-1">{erro}</p>}
    </div>
  );
}
