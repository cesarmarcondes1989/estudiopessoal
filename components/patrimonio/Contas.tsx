"use client";
import { useActionState, useState } from "react";
import { editarConta, alternarConta } from "@/app/(studio)/patrimonio/actions";
import type { Conta } from "@/lib/patrimonio";
import { brl, mesCurto } from "@/lib/fmt";

export const usd = (v: number | null | undefined) => (v == null ? "—" : "US$ " + v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
const dolarBR = (v: number) => "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Saldo como aparece nas listas: contas em dólar mostram US$ e o valor em reais.
export function SaldoConta({ c }: { c: Conta }) {
  if (c.moeda !== "USD" || c.saldo_moeda == null) return <>{brl(c.saldo)}</>;
  return <span className="inline-flex flex-col items-end leading-tight"><span>{usd(c.saldo_moeda)}</span><span className="note">{brl(c.saldo)}{c.cotacao ? ` · dólar ${dolarBR(c.cotacao)}` : ""}</span></span>;
}

// Lista de contas em Configurar: toque numa conta para editar nome, dono, tipo, moeda e saldo.
export default function Contas({ contas, dolar }: { contas: Conta[]; dolar: number | null }) {
  const [aberta, setAberta] = useState<number | null>(null);
  return (
    <div>
      {contas.map((c) => (
        <div key={c.id} className={`border-t border-line first:border-t-0 ${c.ativa ? "" : "opacity-50"}`}>
          <button className="w-full flex items-center gap-3 py-2.5 text-left" onClick={() => setAberta(aberta === c.id ? null : c.id)} aria-expanded={aberta === c.id}>
            <span className="flex-1 min-w-0"><span className="block truncate">{c.nome}</span>
              <span className="note">{c.dono} · {c.tipo === "liquido" ? "líquido" : "fixo"}{c.moeda === "USD" ? " · em dólar" : ""}{c.saldo_mes ? ` · ${mesCurto(c.saldo_mes)}` : ""}</span></span>
            <span className="text-right tabular-nums whitespace-nowrap"><SaldoConta c={c} /></span>
            <span className="note">{aberta === c.id ? "▴" : "editar ▾"}</span>
          </button>
          {aberta === c.id && <Editor c={c} dolar={dolar} fechar={() => setAberta(null)} />}
        </div>
      ))}
    </div>
  );
}

function Editor({ c, dolar, fechar }: { c: Conta; dolar: number | null; fechar: () => void }) {
  const [msg, acao, pend] = useActionState(async (p: string | null, f: FormData) => { const r = await editarConta(p, f); if (r === "ok") fechar(); return r; }, null);
  const [moeda, setMoeda] = useState(c.moeda);
  const [saldo, setSaldo] = useState(c.moeda === "USD" ? (c.saldo_moeda != null ? String(c.saldo_moeda) : "") : c.saldo != null ? String(c.saldo) : "");
  const num = Number(saldo.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return (
    <form action={acao} className="grid gap-x-3 sm:grid-cols-2 pb-4">
      <input type="hidden" name="id" value={c.id} />
      <div className="sm:col-span-2"><label className="lbl">Nome</label><input className="in" name="nome" defaultValue={c.nome} required /></div>
      <div><label className="lbl">Dono</label><select className="in" name="dono" defaultValue={c.dono}><option>César</option><option>Ana</option><option>Casal</option></select></div>
      <div><label className="lbl">Tipo</label><select className="in" name="tipo" defaultValue={c.tipo}><option value="liquido">líquido</option><option value="fixo">fixo</option></select></div>
      <div><label className="lbl">Moeda</label>
        <select className="in" name="moeda" value={moeda} onChange={(e) => { setMoeda(e.target.value as Conta["moeda"]); setSaldo(""); }}>
          <option value="BRL">Real (R$)</option><option value="USD">Dólar (US$)</option>
        </select></div>
      <div><label className="lbl">Saldo{c.saldo_mes ? ` de ${mesCurto(c.saldo_mes)}` : ""} em {moeda === "USD" ? "US$" : "R$"}</label>
        <input className="in" name="saldo" inputMode="decimal" value={saldo} onChange={(e) => setSaldo(e.target.value)} placeholder={moeda === "USD" ? "ex: 6000" : "ex: 15000"} /></div>
      {moeda === "USD" && <p className="note sm:col-span-2 mt-1">{dolar ? `Dólar de hoje: ${dolarBR(dolar)}${saldo && Number.isFinite(num) ? ` → ${brl(num * dolar)}` : ""}. Ao salvar, o valor em reais é recalculado com essa cotação.` : "Sem cotação do dólar agora; tente salvar em instantes."}</p>}
      <div className="flex gap-2 mt-3 sm:col-span-2 flex-wrap items-center">
        <button className="btn" disabled={pend}>{pend ? "Salvando…" : "Salvar"}</button>
        <button type="button" className="btn-g" onClick={fechar}>Cancelar</button>
        <button type="button" className="btn-g ml-auto" onClick={async () => { await alternarConta(c.id, !c.ativa); fechar(); }}>{c.ativa ? "Arquivar" : "Reativar"}</button>
        {msg && msg !== "ok" && <span className="note dn w-full">{msg}</span>}
      </div>
    </form>
  );
}
