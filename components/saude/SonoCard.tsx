"use client";
import { useState } from "react";
import { avaliarNoite, hm, resumoSono, type NoiteSono } from "@/lib/saude/qualidade";

const COR = { profundo: "#3b4fd8", rem: "#a17ef0", leve: "#4fc1c6", acordado: "#f39c4a", sono: "#4fc1c6" };
const MAX_H = 10;
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const diaCurto = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", timeZone: "America/Sao_Paulo" }).replace(".", "");

// Quadro do sono: as últimas 14 noites em barras (com as fases do Apple Watch), a nota de cada noite
// com o porquê, e o resumo da semana comparado com a anterior.
export default function SonoCard({ noites, crises }: { noites: NoiteSono[]; crises: string[] }) {
  const lista = noites.filter((n) => n.horas != null).sort((a, b) => a.dia.localeCompare(b.dia)).slice(-14);
  const [selDia, setSelDia] = useState<string | null>(lista.at(-1)?.dia ?? null);
  if (!lista.length) return null;
  const r = resumoSono(lista);
  const sel = lista.find((n) => n.dia === selDia) ?? lista.at(-1)!;
  const av = avaliarNoite(sel)!;
  const criseNa = (n: NoiteSono) => !!n.deitou && !!n.acordou && crises.some((c) => c >= n.deitou! && c <= n.acordou!);

  const tendencia = r.horas7 != null && r.horasAntes != null ? r.horas7 - r.horasAntes : null;
  const conclusao = r.nota7 == null ? null
    : r.nota7 >= 75 ? "Você está dormindo bem nesta semana."
    : r.nota7 >= 55 ? "Sono razoável nesta semana; dá para melhorar."
    : "Semana de sono ruim: vale olhar o porquê embaixo.";

  return (
    <div className="card">
      <div className="row !items-start">
        <div className="flex-1">
          <div className="card-t !mb-0.5">Sono</div>
          {conclusao && <p className="text-[15px]">{conclusao}</p>}
        </div>
        {r.nota7 != null && <div className="text-right"><div className="num text-[28px]">{r.nota7}</div><div className="note text-[12px]">nota média (7 noites)</div></div>}
      </div>

      <div className="flex gap-4 flex-wrap mt-2 text-sm">
        {r.horas7 != null && <span><b>{hm(r.horas7)}</b> <span className="note">por noite</span>{tendencia != null && Math.abs(tendencia) >= 0.15 && <span className={tendencia > 0 ? "up" : "dn"}> {tendencia > 0 ? "▲" : "▼"} {hm(Math.abs(tendencia))} vs semana anterior</span>}</span>}
        {r.curtas7 > 0 && <span className="dn">{r.curtas7} noite{r.curtas7 > 1 ? "s" : ""} com menos de 6h</span>}
        {r.desvioDeitarMin != null && <span className={r.desvioDeitarMin > 60 ? "dn" : "note"}>{r.desvioDeitarMin > 60 ? `horário de deitar irregular (varia ~${hm(r.desvioDeitarMin / 60)})` : "horário de deitar regular"}</span>}
      </div>

      {/* barras: altura = horas dormindo; cores = fases */}
      <div className="flex items-end gap-1.5 h-[150px] mt-4" role="list" aria-label="Noites">
        {lista.map((n) => {
          const a = avaliarNoite(n)!, h = Number(n.horas), alt = Math.min(1, h / MAX_H) * 120;
          const fases = n.profundo_min != null ? [["acordado", n.acordado_min ?? 0], ["leve", n.leve_min ?? 0], ["rem", n.rem_min ?? 0], ["profundo", n.profundo_min ?? 0]] as const : null;
          const totalF = fases ? fases.reduce((t, [, m]) => t + m, 0) || 1 : 1;
          return (
            <button key={n.dia} role="listitem" className={`flex-1 min-w-0 flex flex-col items-center justify-end h-full rounded-md ${n.dia === sel.dia ? "bg-white/10" : "hover:bg-white/5"}`} onClick={() => setSelDia(n.dia)} title={`${diaCurto(n.dia)}: ${hm(h)} · ${a.rotulo}`}>
              <span className="text-[10px] text-mut mb-0.5">{h.toFixed(1).replace(".", ",")}{criseNa(n) ? " 😮‍💨" : ""}</span>
              <div className="w-full max-w-[26px] rounded-t-[5px] overflow-hidden flex flex-col" style={{ height: alt }}>
                {fases ? fases.map(([f, m]) => <div key={f} style={{ height: `${(m / totalF) * 100}%`, background: COR[f] }} />) : <div className="h-full" style={{ background: COR.sono }} />}
              </div>
              <span className="w-2 h-2 rounded-full mt-1" style={{ background: a.cor }} aria-hidden />
              <span className="text-[10px] text-mut mt-0.5 w-full text-center">{n.dia.slice(8)}</span>
            </button>
          );
        })}
      </div>
      <div className="flex gap-3 flex-wrap mt-2 text-[12px] note">
        {(["profundo", "rem", "leve", "acordado"] as const).map((f) => <span key={f} className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: COR[f] }} />{f === "rem" ? "REM" : f === "leve" ? "essencial (leve)" : f}</span>)}
        <span>· bolinha: nota da noite</span>
      </div>

      {/* detalhe da noite escolhida */}
      <div className="mt-3 p-3 rounded-[10px] bg-white/5">
        <div className="flex items-center gap-2 flex-wrap">
          <b>Noite de {diaCurto(sel.dia)}</b>
          <span className="tag" style={{ background: av.cor, color: "#0b1430" }}>{av.rotulo} · {av.nota}</span>
          {sel.deitou && sel.acordou && <span className="note text-sm">{hora(sel.deitou)} → {hora(sel.acordou)}</span>}
          {criseNa(sel) && <span className="tag dn">crise de asma nesta noite</span>}
        </div>
        <div className="flex gap-x-4 gap-y-1 flex-wrap mt-2 text-sm">
          <span><b>{hm(Number(sel.horas))}</b> <span className="note">dormindo</span></span>
          {av.eficiencia != null && <span><b>{Math.round(av.eficiencia * 100)}%</b> <span className="note">eficiência</span></span>}
          {sel.profundo_min != null && <span><b>{sel.profundo_min} min</b> <span className="note">profundo</span></span>}
          {sel.rem_min != null && <span><b>{hm(sel.rem_min / 60)}</b> <span className="note">REM</span></span>}
          {sel.acordado_min != null && <span><b>{sel.acordado_min} min</b> <span className="note">acordado</span></span>}
          {sel.spo2_media != null && <span><b>{Number(sel.spo2_media).toFixed(0)}%</b> <span className="note">saturação</span></span>}
          {sel.fc_repouso != null && <span><b>{Math.round(Number(sel.fc_repouso))} bpm</b> <span className="note">FC repouso</span></span>}
        </div>
        <p className="note text-[13px] mt-2">{av.motivos.join(" · ")}</p>
      </div>
      <p className="note text-[12px] mt-2">Nota de 0 a 100: duração (7 a 9 h é o ideal), eficiência na cama, sono profundo e REM, despertares e saturação. É uma referência, não um diagnóstico.</p>
    </div>
  );
}
