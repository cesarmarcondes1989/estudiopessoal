"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { apagarTarefa, salvarTarefa } from "@/app/actions";
import { DESTINOS } from "@/lib/modules";
import type { Subtarefa, Tarefa } from "@/lib/tarefas";
import AnexosTarefa from "./AnexosTarefa";

// Janela para criar ou editar uma tarefa com todos os detalhes.
export default function EditorTarefa({ tarefa, aoFechar }: { tarefa: Tarefa | null; aoFechar: () => void }) {
  const router = useRouter();
  const [titulo, setTitulo] = useState(tarefa?.titulo ?? "");
  const [notas, setNotas] = useState(tarefa?.notas ?? "");
  const [prazo, setPrazo] = useState(tarefa?.prazo ?? "");
  const [hora, setHora] = useState(tarefa?.hora?.slice(0, 5) ?? "");
  const [prioridade, setPrioridade] = useState(tarefa?.prioridade ?? 0);
  const [modulo, setModulo] = useState(tarefa?.modulo ?? "Tarefas");
  const [subs, setSubs] = useState<Subtarefa[]>(tarefa?.subtarefas ?? []);
  const [novoItem, setNovoItem] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, start] = useTransition();
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") aoFechar(); };
    addEventListener("keydown", k);
    caixa.current?.querySelector<HTMLInputElement>("input")?.focus();
    return () => removeEventListener("keydown", k);
  }, [aoFechar]);

  const addItem = () => { const t = novoItem.trim(); if (t) { setSubs([...subs, { texto: t, feita: false }]); setNovoItem(""); } };
  const atalho = (dias: number) => { const d = new Date(new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) + "T12:00:00"); d.setDate(d.getDate() + dias); setPrazo(d.toISOString().slice(0, 10)); };

  function salvar() {
    setErro(null);
    start(async () => {
      try {
        await salvarTarefa(tarefa?.id ?? null, {
          titulo, notas: notas || null, prazo: prazo || null, hora: hora || null,
          prioridade: prioridade as 0 | 1, modulo, subtarefas: novoItem.trim() ? [...subs, { texto: novoItem.trim(), feita: false }] : subs,
        });
        aoFechar(); router.refresh();
      } catch (e) { setErro((e as Error).message.includes("título") ? "Dê um título para a tarefa." : "Não consegui salvar. Tente de novo."); }
    });
  }
  function apagar() {
    if (!tarefa || !confirm("Apagar esta tarefa?")) return;
    start(async () => { await apagarTarefa(tarefa.id); aoFechar(); router.refresh(); });
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex justify-center items-start px-4 pt-[6vh] overflow-y-auto" onClick={aoFechar}>
      <div ref={caixa} role="dialog" aria-modal="true" aria-label={tarefa ? "Editar tarefa" : "Nova tarefa"}
        className="card w-full max-w-[620px] mb-10" onClick={(e) => e.stopPropagation()}>
        <div className="card-t">{tarefa ? "Editar tarefa" : "Nova tarefa"}<small><button onClick={aoFechar} aria-label="Fechar" className="text-base">✕</button></small></div>

        <label className="note">Título</label>
        <input className="in mb-3" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} placeholder="O que precisa ser feito" />

        <label className="note">Detalhamento</label>
        <textarea className="in mb-3 min-h-[110px]" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={5000}
          placeholder="Contexto, links, nomes, o que significa estar pronto…" />

        <div className="grid gap-3 sm:grid-cols-[1fr_120px] mb-1">
          <div>
            <label className="note">Data para finalizar</label>
            <input type="date" className="in" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
          </div>
          <div>
            <label className="note">Hora</label>
            <input type="time" className="in" value={hora} onChange={(e) => setHora(e.target.value)} disabled={!prazo} />
          </div>
        </div>
        <div className="flex gap-1.5 flex-wrap mb-3">
          {([["Hoje", 0], ["Amanhã", 1], ["Em 1 semana", 7], ["Em 1 mês", 30]] as const).map(([r, d]) => (
            <button key={r} type="button" className="chip" onClick={() => atalho(d)}>{r}</button>
          ))}
          {prazo && <button type="button" className="chip" onClick={() => { setPrazo(""); setHora(""); }}>Sem data</button>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 mb-3">
          <div>
            <label className="note">Prioridade</label>
            <select className="in" value={prioridade} onChange={(e) => setPrioridade(Number(e.target.value))}>
              <option value={0}>Normal</option><option value={1}>Alta</option>
            </select>
          </div>
          <div>
            <label className="note">Módulo</label>
            <select className="in" value={modulo} onChange={(e) => setModulo(e.target.value)}>
              {DESTINOS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
        </div>

        <label className="note">Checklist {subs.length > 0 && `· ${subs.filter((s) => s.feita).length} de ${subs.length}`}</label>
        <div className="mb-2">
          {subs.map((s, i) => (
            <div key={i} className="row group">
              <input type="checkbox" className="w-[18px] h-[18px] accent-teal" checked={s.feita} aria-label={s.texto}
                onChange={(e) => setSubs(subs.map((x, j) => (j === i ? { ...x, feita: e.target.checked } : x)))} />
              <input className="flex-1 bg-transparent outline-none min-w-0" value={s.texto} maxLength={300} aria-label="Item do checklist"
                onChange={(e) => setSubs(subs.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)))} />
              <button type="button" className="note" aria-label="Remover item" onClick={() => setSubs(subs.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 mb-4">
          <input className="in" value={novoItem} onChange={(e) => setNovoItem(e.target.value)} maxLength={300} placeholder="Adicionar etapa"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(); } }} />
          <button type="button" className="btn-g" onClick={addItem}>Adicionar</button>
        </div>

        {tarefa && <AnexosTarefa tarefaId={tarefa.id} />}

        {erro && <p className="note dn mb-2">{erro}</p>}
        <div className="flex gap-2 flex-wrap">
          <button className="btn" onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
          <button className="btn-g" onClick={aoFechar}>Cancelar</button>
          {tarefa && <button className="btn-g ml-auto" onClick={apagar} disabled={salvando}>Apagar</button>}
        </div>
      </div>
    </div>
  );
}
