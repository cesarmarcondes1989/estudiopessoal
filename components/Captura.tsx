"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmarCaptura } from "@/app/actions";
import { DESTINOS } from "@/lib/modules";
import type { Entendimento } from "@/lib/captura";

const EXEMPLOS = [
  "aportei R$ 5.000 no Tesouro hoje",
  "ligar pro recrutador do Nubank amanhã às 10h",
  "renovar seguro do carro até sexta, urgente",
  "preparar perguntas do workshop de quinta",
];
const dataBR = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" });

export default function Captura() {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [ent, setEnt] = useState<(Entendimento & { via: string }) | null>(null);
  const [destino, setDestino] = useState("Tarefas");
  const [msg, setMsg] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [salvando, start] = useTransition();

  async function analisar(t: string) {
    if (!t.trim()) return;
    setMsg(null); setCarregando(true);
    try {
      const r = await fetch("/api/captura", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texto: t }) });
      if (!r.ok) throw new Error();
      const e = await r.json();
      setEnt(e); setDestino(e.destino);
    } catch { setMsg("Não consegui entender agora. Tente de novo."); }
    finally { setCarregando(false); }
  }
  function confirmar() {
    if (!ent) return;
    start(async () => {
      try {
        const r = await confirmarCaptura(texto, ent, destino);
        setMsg(`Guardado em ${destino}${r.tarefa && destino !== "Tarefas" ? " e nas tarefas" : ""}.`);
        setEnt(null); setTexto(""); router.refresh();
      } catch { setMsg("Erro ao salvar. Tente de novo."); }
    });
  }

  const campos: [string, string][] = ent ? [
    ["Vai para", destino],
    ["Tipo", ent.tipo + (ent.eh_tarefa && destino !== "Tarefas" ? " + tarefa" : "")],
    ...(ent.valor != null ? [["Valor", "R$ " + ent.valor.toLocaleString("pt-BR")] as [string, string]] : []),
    ...(ent.prazo ? [["Quando", dataBR(ent.prazo) + (ent.hora ? " às " + ent.hora : "")] as [string, string]] : []),
    ...(ent.prioridade ? [["Prioridade", "alta"] as [string, string]] : []),
  ] : [];

  return (
    <div className="card" style={{ borderColor: "var(--color-teal)" }}>
      <div className="card-t">Anotar qualquer coisa <small>escreva do jeito que vier: o Studio guarda no lugar certo</small></div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); analisar(texto); }}>
        <input className="in" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="ex: aportei R$ 5.000 no Tesouro hoje" aria-label="Anotação" maxLength={1000} />
        <button className="btn" disabled={carregando || !texto.trim()}>{carregando ? "Lendo…" : "Enviar"}</button>
      </form>
      {!ent && (
        <div className="flex gap-1.5 flex-wrap mt-2.5">
          {EXEMPLOS.map((x) => <button key={x} className="chip" onClick={() => { setTexto(x); analisar(x); }}>{x}</button>)}
        </div>
      )}
      {ent && (
        <div className="mt-3.5 p-3.5 rounded-xl bg-bg3">
          <p className="mb-2">Entendi: <b>{ent.titulo}</b></p>
          <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(130px,1fr))]">
            {campos.map(([a, b]) => <div key={a}><div className="note">{a}</div><div className="font-semibold">{b}</div></div>)}
          </div>
          <div className="flex gap-2 mt-3 flex-wrap">
            <button className="btn" onClick={confirmar} disabled={salvando}>{salvando ? "Salvando…" : "Confirmar"}</button>
            <select className="in !w-auto !text-sm" value={destino} onChange={(e) => setDestino(e.target.value)} aria-label="Mudar destino">
              {DESTINOS.map((d) => <option key={d}>{d}</option>)}
            </select>
            <button className="btn-g" onClick={() => setEnt(null)}>Descartar</button>
          </div>
          {ent.via === "regras" && <p className="note mt-2">Entendido por regras simples (configure ANTHROPIC_API_KEY para usar o Claude).</p>}
        </div>
      )}
      {msg && <p className="note mt-3 up">{msg}</p>}
    </div>
  );
}
