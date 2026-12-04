"use client";
import { useOptimistic, useState, useTransition } from "react";
import { apagarTarefa, marcarTarefa } from "@/app/actions";
import EditorTarefa from "./EditorTarefa";
import type { Tarefa } from "@/lib/tarefas";

export type { Tarefa };

const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const diasAte = (iso: string) => Math.round((new Date(iso + "T12:00:00").getTime() - new Date(hoje() + "T12:00:00").getTime()) / 864e5);
function grupo(t: Tarefa) {
  if (t.concluida) return "Feitas";
  if (!t.prazo) return t.prioridade ? "Hoje" : "Sem data";
  const d = diasAte(t.prazo);
  return d < 0 ? "Atrasadas" : d === 0 ? "Hoje" : d <= 7 ? "Próximos 7 dias" : "Depois";
}
const ORDEM = ["Atrasadas", "Hoje", "Próximos 7 dias", "Depois", "Sem data", "Feitas"];
const dataBR = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });
function quando(t: Tarefa, g: string) {
  if (!t.prazo) return null;
  const h = t.hora ? " · " + t.hora.slice(0, 5) : "";
  if (g === "Atrasadas") { const d = -diasAte(t.prazo); return `${d} dia${d > 1 ? "s" : ""} atrasada`; }
  if (g === "Hoje") return t.hora ? t.hora.slice(0, 5) : null;
  return dataBR(t.prazo) + h;
}

// Botão "Nova tarefa" que abre o editor completo.
export function NovaTarefa() {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className="hover:text-ink font-semibold text-teal" onClick={() => setAberto(true)}>+ Nova tarefa</button>
      {aberto && <EditorTarefa tarefa={null} aoFechar={() => setAberto(false)} />}
    </>
  );
}

export default function ListaTarefas({ tarefas, mostrarFeitas = false }: { tarefas: Tarefa[]; mostrarFeitas?: boolean }) {
  const [lista, mudar] = useOptimistic(tarefas, (s: Tarefa[], a: { id: number; concluida?: boolean; apagar?: boolean }) =>
    a.apagar ? s.filter((t) => t.id !== a.id) : s.map((t) => (t.id === a.id ? { ...t, concluida: !!a.concluida } : t)));
  const [, start] = useTransition();
  const [editando, setEditando] = useState<Tarefa | null>(null);
  const grupos = ORDEM.filter((g) => mostrarFeitas || g !== "Feitas")
    .map((g) => [g, lista.filter((t) => grupo(t) === g)] as const).filter(([, l]) => l.length);

  if (!grupos.length) return <p className="note">Nada pendente. Anote algo acima.</p>;
  return (
    <div>
      {grupos.map(([g, l]) => (
        <div key={g}>
          <p className={`note mt-2 mb-0.5 ${g === "Atrasadas" ? "dn" : ""}`}>{g}</p>
          {l.map((t) => {
            const feitas = t.subtarefas.filter((s) => s.feita).length;
            const q = quando(t, g);
            return (
              <div key={t.id} className={`row group ${t.concluida ? "opacity-50" : ""}`}>
                <input type="checkbox" checked={t.concluida} className="w-[18px] h-[18px] accent-teal" aria-label={`Concluir ${t.titulo}`}
                  onChange={(e) => { const c = e.target.checked; start(async () => { mudar({ id: t.id, concluida: c }); await marcarTarefa(t.id, c); }); }} />
                <button className="text-left flex-1 min-w-[140px] hover:text-teal" onClick={() => setEditando(t)} title="Abrir detalhes">
                  <span className={t.concluida ? "line-through" : ""}>{t.titulo}</span>
                  {t.notas && <span className="block note truncate max-w-[52ch]">{t.notas}</span>}
                </button>
                {t.prioridade === 1 && !t.concluida && <span className="tag dn">alta</span>}
                {t.anexos > 0 && <span className="tag" title={`${t.anexos} anexo(s)`}>📎 {t.anexos}</span>}
                {t.subtarefas.length > 0 && <span className={`tag ${feitas === t.subtarefas.length ? "up" : ""}`}>☑ {feitas}/{t.subtarefas.length}</span>}
                {q && <span className={`note ${g === "Atrasadas" ? "dn" : ""}`}>{q}</span>}
                <span className="val tag">{t.modulo}</span>
                <button aria-label="Apagar tarefa" className="note opacity-0 group-hover:opacity-100 focus:opacity-100"
                  onClick={() => { if (confirm("Apagar esta tarefa?")) start(async () => { mudar({ id: t.id, apagar: true }); await apagarTarefa(t.id); }); }}>✕</button>
              </div>
            );
          })}
        </div>
      ))}
      {editando && <EditorTarefa tarefa={editando} aoFechar={() => setEditando(null)} />}
    </div>
  );
}
