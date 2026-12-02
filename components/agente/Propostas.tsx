"use client";
import { useOptimistic, useTransition } from "react";
import { decidirProposta } from "@/app/actions";

export type Proposta = { id: number; resumo: string; motivo: string | null; origem: string; criado_em: string };

// Propostas do agente: nada muda até você clicar em Aplicar.
export default function Propostas({ itens, compacto = false }: { itens: Proposta[]; compacto?: boolean }) {
  const [lista, tirar] = useOptimistic(itens, (s: Proposta[], id: number) => s.filter((p) => p.id !== id));
  const [, start] = useTransition();
  if (!lista.length) return <p className="note">Nenhuma proposta esperando você.</p>;
  const decidir = (id: number, aplicar: boolean) => start(async () => { tirar(id); await decidirProposta(id, aplicar); });
  return (
    <div>
      {lista.slice(0, compacto ? 3 : 50).map((p) => (
        <div key={p.id} className="row">
          <div className="flex-1 min-w-[180px]">
            <div className="font-semibold">{p.resumo}{p.origem === "rotina" && <span className="tag ml-2 align-middle">tarefa parada</span>}</div>
            {p.motivo && <div className="note">{p.motivo}</div>}
          </div>
          <div className="flex gap-1.5">
            <button className="btn !min-h-[34px] !py-1 !px-3 text-sm" onClick={() => decidir(p.id, true)}>Aplicar</button>
            <button className="btn-g !min-h-[34px] !py-1 !px-3 text-sm" onClick={() => decidir(p.id, false)}>Recusar</button>
          </div>
        </div>
      ))}
      {compacto && lista.length > 3 && <p className="note mt-2">+{lista.length - 3} no Agente</p>}
    </div>
  );
}
