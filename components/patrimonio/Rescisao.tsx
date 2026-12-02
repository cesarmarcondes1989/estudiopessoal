"use client";
import { useState } from "react";
import type { Cenario } from "@/lib/patrimonio";
import { mesesDeLiberdade } from "@/lib/liberdade";
import { brl } from "@/lib/fmt";

export default function Rescisao({ cenarios, custo, liquido, selic }: { cenarios: Cenario[]; custo: number; liquido: number; selic: number | null }) {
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
        {custo > 0 && <p className="note mt-2">{ganho(liquido, c.total, custo, selic)}</p>}
      </div>
    </>
  );
}

// Quantos meses de liberdade a rescisão acrescenta, com o dinheiro rendendo a Selic.
function ganho(liquido: number, total: number, custo: number, selic: number | null) {
  const antes = mesesDeLiberdade(liquido, custo, selic).meses, depois = mesesDeLiberdade(liquido + total, custo, selic).meses;
  if (depois === null) return antes === null ? "Você já vive de renda; a rescisão é folga." : "Com ela, o rendimento passa a cobrir o custo de vida para sempre.";
  if (antes == null || depois === undefined) return `+${Math.floor(total / custo)} meses de liberdade`;
  return `+${depois - antes} meses de liberdade (rendendo a Selic)`;
}
