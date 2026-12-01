"use client";
import { useState } from "react";
import type { Cenario } from "@/lib/patrimonio";
import { brl } from "@/lib/fmt";

export default function Rescisao({ cenarios, custo }: { cenarios: Cenario[]; custo: number }) {
  const [i, setI] = useState(Math.min(1, cenarios.length - 1));
  if (!cenarios.length) return <p className="note">Cadastre os cenários em Configurar.</p>;
  const c = cenarios[i];
  return (
    <>
      <div className="flex gap-1.5 flex-wrap">
        {cenarios.map((x, k) => <button key={x.id} className={`chip ${k === i ? "chip-on" : ""}`} onClick={() => setI(k)}>{x.nome}</button>)}
      </div>
      <div className="mt-3">
        <div className="row"><span>Rescisão líquida</span><span className="val">{brl(c.liquido)}</span></div>
        <div className="row"><span>Verbas (férias, 13º, saldo)</span><span className="val">{brl(c.verbas)}</span></div>
        <div className="row"><span>Seguro-desemprego</span><span className="val">{brl(c.seguro)}</span></div>
        <div className="row"><b>Entra na conta</b><b className="val text-yel">{brl(c.total)}</b></div>
        {custo > 0 && <p className="note mt-2">+{Math.floor(c.total / custo)} meses de liberdade</p>}
      </div>
    </>
  );
}
