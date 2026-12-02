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
        <div className="row"><span>Patrimônio líquido no cenário</span><span className="val">{brl(c.liquido)}</span></div>
        <div className="row"><span>+ Verbas (férias, 13º, saldo)</span><span className="val up">+{brl(c.verbas)}</span></div>
        <div className="row"><span>+ Seguro-desemprego</span><span className="val up">+{brl(c.seguro)}</span></div>
        <div className="row"><b>Total disponível</b><b className="val text-yel">{brl(c.total)}</b></div>
        {custo > 0 && <p className="note mt-2">{ganho(liquido, c.total, custo, selic)}</p>}
      </div>
    </>
  );
}

// Meses de liberdade no cenário (o total rendendo a Selic), comparados com hoje.
function ganho(liquido: number, total: number, custo: number, selic: number | null) {
  const hoje = mesesDeLiberdade(liquido, custo, selic).meses, cen = mesesDeLiberdade(total, custo, selic).meses;
  if (cen === undefined) return "";
  if (cen === null) return hoje === null ? "Rendendo a Selic, o custo de vida fica coberto para sempre, como hoje." : "Rendendo a Selic, esse total cobre o custo de vida para sempre.";
  const dif = hoje == null ? null : cen - hoje;
  return `Dá ${cen} meses de liberdade rendendo a Selic${dif != null && dif !== 0 ? ` (${dif > 0 ? "+" : ""}${dif} em relação a hoje)` : ""}.`;
}
