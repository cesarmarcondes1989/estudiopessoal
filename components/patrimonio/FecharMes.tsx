"use client";
import { useActionState, useState } from "react";
import { fecharMes } from "@/app/(studio)/patrimonio/actions";
import type { Conta } from "@/lib/patrimonio";
import { brl, mesAtual, mesLongo } from "@/lib/fmt";

const parse = (s: string) => { const t = s.replace(/[R$\s]/g, ""); const x = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return Number.isFinite(x) ? x : 0; };

export default function FecharMes({ contas, liquidoAnterior, dolar }: { contas: Conta[]; liquidoAnterior: number; dolar: number | null }) {
  const [aberto, setAberto] = useState(false);
  const [mes, setMes] = useState(mesAtual());
  const inicial = (c: Conta) => { const v = c.moeda === "USD" ? c.saldo_moeda : c.saldo; return v != null ? String(v) : ""; };
  const [vals, setVals] = useState<Record<number, string>>(() => Object.fromEntries(contas.map((c) => [c.id, inicial(c)])));
  const emReais = (c: Conta) => { const v = parse(vals[c.id] ?? ""); return c.moeda === "USD" ? v * (dolar ?? c.cotacao ?? 0) : v; };
  const [msg, acao, pend] = useActionState(fecharMes, null);
  const ativas = contas.filter((c) => c.ativa);
  const novoLiq = ativas.filter((c) => c.tipo === "liquido").reduce((s, c) => s + emReais(c), 0);
  const meses = Array.from({ length: 4 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; });

  if (!ativas.length) return null;
  if (!aberto) return <button className="btn" onClick={() => setAberto(true)}>Fechar o mês</button>;
  return (
    <form action={acao} className="card w-full mb-3.5" style={{ borderColor: "var(--color-yel)" }}>
      <div className="card-t">Fechamento do mês <small>só o que mudou</small></div>
      <div className="flex gap-2 items-center flex-wrap mb-1">
        <label className="note" htmlFor="mes">Mês</label>
        <select id="mes" name="mes" className="in !w-auto" value={mes} onChange={(e) => setMes(e.target.value)}>
          {meses.map((m) => <option key={m} value={m}>{mesLongo(m)}</option>)}
        </select>
      </div>
      {(["liquido", "fixo"] as const).map((tipo) => (
        <div key={tipo}>
          <p className="note mt-3">{tipo === "liquido" ? "Líquido" : "Fixo (imóveis, FGTS)"}</p>
          <div className="grid gap-x-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
            {ativas.filter((c) => c.tipo === tipo).map((c) => (
              <div key={c.id}>
                <label className="lbl" htmlFor={`c${c.id}`}>{c.nome} · {c.dono}{c.moeda === "USD" ? " · em US$" : ""}</label>
                <input className="in" id={`c${c.id}`} name={`c${c.id}`} inputMode="decimal" value={vals[c.id] ?? ""}
                  onChange={(e) => setVals((v) => ({ ...v, [c.id]: e.target.value }))} />
                {c.moeda === "USD" && <p className="note -mt-1 mb-1">{dolar ? `= ${brl(emReais(c))} (dólar R$ ${dolar.toFixed(2).replace(".", ",")})` : "sem cotação do dólar agora"}</p>}
              </div>
            ))}
          </div>
        </div>
      ))}
      <div className="flex gap-2.5 mt-4 items-center flex-wrap">
        <button className="btn" disabled={pend}>{pend ? "Salvando…" : "Salvar fechamento"}</button>
        <button type="button" className="btn-g" onClick={() => setAberto(false)}>Fechar</button>
        <span className="note">Líquido novo: {brl(novoLiq)} ({novoLiq >= liquidoAnterior ? "+" : ""}{brl(novoLiq - liquidoAnterior)})</span>
        {msg && <span className={`note ${msg === "ok" ? "up" : "dn"}`}>{msg === "ok" ? "Fechamento salvo." : msg}</span>}
      </div>
    </form>
  );
}
