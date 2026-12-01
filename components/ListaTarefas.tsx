"use client";
import { useOptimistic, useTransition } from "react";
import { apagarTarefa, marcarTarefa } from "@/app/actions";

export type Tarefa = { id: number; titulo: string; modulo: string; prioridade: number; prazo: string | null; hora: string | null; concluida: boolean };

const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
function grupo(t: Tarefa) {
  if (t.concluida) return "Feitas";
  if (!t.prazo) return t.prioridade ? "Hoje" : "Sem data";
  const h = hoje();
  if (t.prazo <= h) return t.prazo < h ? "Atrasadas" : "Hoje";
  const fimSemana = new Date(h + "T12:00:00"); fimSemana.setDate(fimSemana.getDate() + 7);
  return t.prazo <= fimSemana.toISOString().slice(0, 10) ? "Próximos 7 dias" : "Depois";
}
const ORDEM = ["Atrasadas", "Hoje", "Próximos 7 dias", "Depois", "Sem data", "Feitas"];
const dataBR = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });

export default function ListaTarefas({ tarefas, mostrarFeitas = false }: { tarefas: Tarefa[]; mostrarFeitas?: boolean }) {
  const [lista, mudar] = useOptimistic(tarefas, (s: Tarefa[], a: { id: number; concluida?: boolean; apagar?: boolean }) =>
    a.apagar ? s.filter((t) => t.id !== a.id) : s.map((t) => (t.id === a.id ? { ...t, concluida: !!a.concluida } : t)));
  const [, start] = useTransition();
  const grupos = ORDEM.filter((g) => mostrarFeitas || g !== "Feitas")
    .map((g) => [g, lista.filter((t) => grupo(t) === g)] as const).filter(([, l]) => l.length);

  if (!grupos.length) return <p className="note">Nada pendente. Anote algo acima.</p>;
  return (
    <div>
      {grupos.map(([g, l]) => (
        <div key={g}>
          <p className={`note mt-2 mb-0.5 ${g === "Atrasadas" ? "dn" : ""}`}>{g}</p>
          {l.map((t) => (
            <label key={t.id} className={`row cursor-pointer group ${t.concluida ? "opacity-50" : ""}`}>
              <input type="checkbox" checked={t.concluida} className="w-[18px] h-[18px] accent-teal"
                onChange={(e) => { const c = e.target.checked; start(async () => { mudar({ id: t.id, concluida: c }); await marcarTarefa(t.id, c); }); }} />
              <span className={t.concluida ? "line-through" : ""}>{t.titulo}</span>
              {t.prioridade === 1 && !t.concluida && <span className="tag dn">alta</span>}
              {t.prazo && g !== "Hoje" && <span className="note">{dataBR(t.prazo)}{t.hora ? " · " + t.hora.slice(0, 5) : ""}</span>}
              {g === "Hoje" && t.hora && <span className="note">{t.hora.slice(0, 5)}</span>}
              <span className="val tag">{t.modulo}</span>
              <button aria-label="Apagar tarefa" className="note opacity-0 group-hover:opacity-100 focus:opacity-100"
                onClick={(e) => { e.preventDefault(); start(async () => { mudar({ id: t.id, apagar: true }); await apagarTarefa(t.id); }); }}>✕</button>
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}
