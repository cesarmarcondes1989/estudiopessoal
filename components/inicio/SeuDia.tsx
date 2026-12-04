"use client";
import { useEffect, useState, useTransition } from "react";
import { atualizarSeuDia } from "@/app/actions";
import type { Recomendacao } from "@/lib/inicio/recomendacao";

const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

// "Seu dia": a recomendação do dia. Se os dados mudaram desde a última, pede uma nova ao abrir.
export default function SeuDia({ inicial }: { inicial: { conteudo: Recomendacao | null; criado_em: string | null; atual: boolean; erro?: string } }) {
  const [rec, setRec] = useState(inicial.conteudo);
  const [quando, setQuando] = useState(inicial.criado_em);
  const [erro, setErro] = useState<string | null>(inicial.erro ?? null);
  const [pend, start] = useTransition();
  const atualizar = (forcar: boolean) => start(async () => {
    const r = await atualizarSeuDia(forcar).catch(() => ({ ok: false as const, erro: "Sem conexão agora." }));
    if (r.ok) { setRec(r.conteudo); setQuando(r.criado_em); setErro(null); } else setErro(r.erro);
  });
  useEffect(() => { if (!inicial.atual && !inicial.erro) atualizar(false); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="card mb-3.5" style={{ borderColor: "var(--color-teal)" }}>
      <div className="row !items-start">
        <div className="flex-1">
          <p className="note text-[13px]">Seu dia</p>
          {rec ? <p className="text-[19px] font-bold leading-snug mt-0.5">{rec.manchete}</p>
            : <p className="text-[17px] font-semibold mt-0.5 note">{pend ? "Lendo seu sono, saúde, treino e tarefas…" : "Ainda sem recomendação."}</p>}
        </div>
        <button className="note text-[13px] hover:text-ink shrink-0" disabled={pend} onClick={() => atualizar(true)} title="Pedir uma nova recomendação">
          {pend ? "atualizando…" : quando ? `atualizado às ${hora(quando)} ↻` : "↻"}
        </button>
      </div>
      {rec && (
        <ul className={`grid gap-2 mt-3 sm:grid-cols-2 ${pend ? "opacity-60" : ""}`}>
          {rec.dicas.map((d, i) => (
            <li key={i} className="flex gap-2.5 items-start rounded-[10px] bg-white/5 p-2.5">
              <span className="text-lg leading-none mt-0.5" aria-hidden>{d.icone}</span>
              <span className="text-[14.5px] leading-snug">{d.texto}</span>
            </li>
          ))}
        </ul>
      )}
      {erro && <p className="note dn mt-2 text-[13px]">{erro}</p>}
    </div>
  );
}
