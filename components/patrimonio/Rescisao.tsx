"use client";
import { useState } from "react";
import type { Cenario, Conta } from "@/lib/patrimonio";
import { calcularCenario, QUEM_SAI } from "@/lib/cenarios";
import { mesesDeLiberdade } from "@/lib/liberdade";
import { brl, brlCurto } from "@/lib/fmt";

// "E se eu sair da empresa?": cada cenário é recalculado com os saldos de hoje.
export default function Rescisao({ cenarios, contas, custo, liquido, total, selic }:
  { cenarios: Cenario[]; contas: Conta[]; custo: number; liquido: number; total: number; selic: number | null }) {
  const [i, setI] = useState(Math.min(1, cenarios.length - 1));
  if (!cenarios.length) return <p className="note">Cadastre os cenários em Configurar.</p>;
  const c = cenarios[i];
  const r = calcularCenario(c, contas, liquido);
  const dif = r.total - total;
  return (
    <>
      <div className="flex gap-1.5 flex-wrap">
        {cenarios.map((x, k) => <button key={x.id} className={`chip ${k === i ? "chip-on" : ""}`} onClick={() => setI(k)}>{x.nome}</button>)}
      </div>
      <p className="note mt-2">{QUEM_SAI[c.demitidos ?? "nenhum"]} da empresa{c.vender_fixos ? ", vendendo os bens fixos" : ""}.</p>
      <div className="mt-2">
        {r.linhas.map(([rot, v, soma]) => (v !== 0 || !soma) && (
          <div key={rot} className="row"><span>{soma ? "+ " : ""}{rot}</span><span className={`val ${soma ? "up" : ""}`}>{soma ? "+" : ""}{brl(v)}</span></div>
        ))}
        <div className="row"><b>Dinheiro disponível</b><b className="val text-yel">{brl(r.dinheiro)}</b></div>
        {r.continuam > 0 && <div className="row"><span>Bens que continuam seus</span><span className="val">{brl(r.continuam)}</span></div>}
        <div className="row"><b>Patrimônio total no cenário</b>
          <b className="val">{brl(r.total)} <span className={`text-[13px] font-medium ${dif >= 0 ? "up" : "dn"}`}>({dif >= 0 ? "+" : ""}{brlCurto(dif)} vs hoje)</span></b></div>
        {custo > 0 && <p className="note mt-2">{liberdade(liquido, r.dinheiro, custo, selic)}</p>}
        {r.semFgts && <p className="note mt-1">Nenhuma conta com “FGTS” no nome entre os bens fixos, então o FGTS e a multa ficaram de fora.</p>}
      </div>
    </>
  );
}

// Meses de liberdade com o dinheiro do cenário rendendo a Selic, comparados com hoje.
function liberdade(liquido: number, dinheiro: number, custo: number, selic: number | null) {
  const hoje = mesesDeLiberdade(liquido, custo, selic).meses, cen = mesesDeLiberdade(dinheiro, custo, selic).meses;
  if (cen === undefined) return "";
  if (cen === null) return hoje === null ? "Rendendo a Selic, o custo de vida fica coberto para sempre, como hoje." : "Rendendo a Selic, esse dinheiro cobre o custo de vida para sempre.";
  const d = hoje == null ? null : cen - hoje;
  return `Dá ${cen} meses de liberdade rendendo a Selic${d ? ` (${d > 0 ? "+" : ""}${d} em relação a hoje)` : ""}.`;
}
