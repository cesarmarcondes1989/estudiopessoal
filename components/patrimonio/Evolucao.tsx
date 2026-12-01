"use client";
import { useEffect, useRef, useState } from "react";
import type { Hist } from "@/lib/patrimonio";
import { brlCurto, mesCurto } from "@/lib/fmt";

// Área empilhada (fixo + líquido) com faixa de previsão até a meta.
export default function Evolucao({ historico, meta, metaAno }: { historico: Hist[]; meta: number; metaAno: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [tam, setTam] = useState({ W: 600, H: 400 });
  const [alcance, setAlcance] = useState(12);
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setTam({ W: el.clientWidth, H: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (historico.length < 2) return <div ref={box} className="min-h-[200px] grid place-items-center note">Feche pelo menos dois meses (ou importe a planilha) para ver a evolução.</div>;

  const { W, H } = tam, ml = 8, mr = 78, mt = 14, mb = 28;
  const fixo = historico.map((h) => h.fixo), tot = historico.map((h) => h.liquido + h.fixo);
  const n = tot.length, base = Math.max(0, n - 13);
  const ritmo = (tot[n - 1] - tot[base]) / Math.max(1, n - 1 - base);
  const proj = Array.from({ length: alcance }, (_, i) => tot[n - 1] + ritmo * (i + 1));
  const folga = (i: number) => Math.abs(ritmo) * 0.35 * (i + 1);
  const N = n + alcance;
  const max = Math.max(meta * 1.05, ...proj.map((p, i) => p + folga(i)), ...tot) || 1;
  const x = (i: number) => ml + (i * (W - ml - mr)) / (N - 1);
  const y = (v: number) => mt + (H - mt - mb) * (1 - v / max);
  const pts = (arr: number[], off = 0) => arr.map((v, i) => `${x(i + off)},${y(v)}`).join(" ");
  const area = (top: number[], bot?: number[]) => pts(top) + " " + top.map((_, i) => `${x(top.length - 1 - i)},${y(bot ? bot[top.length - 1 - i] : 0)}`).join(" ");
  const cone = `${x(n - 1)},${y(tot[n - 1])} ` + proj.map((p, i) => `${x(n + i)},${y(p + folga(i))}`).join(" ") + " " +
    [...proj].map((p, i) => [p, i] as const).reverse().map(([p, i]) => `${x(n + i)},${y(p - folga(i))}`).join(" ");
  const passo = max > 4e6 ? 1e6 : max > 1.5e6 ? 5e5 : max > 6e5 ? 2e5 : 1e5;
  const ticks = Array.from({ length: Math.floor(max / passo) + 1 }, (_, i) => i * passo);
  const meio = Math.floor(n / 2);

  return (
    <>
      <div ref={box} className="relative min-h-[400px]">
        <svg className="absolute inset-0 w-full h-full" role="img" aria-label="Evolução do patrimônio com previsão">
          <style>{`text{font:13px var(--font-sans);fill:#9aa5cf;paint-order:stroke;stroke:#111c44;stroke-width:4px}`}</style>
          {ticks.map((v) => (
            <g key={v}><line x1={ml} x2={W - mr} y1={y(v)} y2={y(v)} stroke="#25356f" /><text x={W - mr + 6} y={y(v) + 4}>{v ? brlCurto(v).replace("R$ ", "") : "0"}</text></g>
          ))}
          <polygon points={area(fixo)} fill="#3b4fd8" />
          <polygon points={area(tot, fixo)} fill="#4fc1c6" />
          <polygon points={cone} fill="#f7e46333" />
          <polyline points={`${x(n - 1)},${y(tot[n - 1])} ` + pts(proj, n)} fill="none" stroke="#f7e463" strokeWidth={2} strokeDasharray="5 4" />
          {meta > 0 && <><line x1={ml} x2={W - mr} y1={y(meta)} y2={y(meta)} stroke="#f7e463" strokeWidth={1.5} /><text x={ml + 4} y={y(meta) - 7} style={{ fill: "#f7e463" }}>meta {metaAno} · {brlCurto(meta)}</text></>}
          {W > 420 && <><text x={x(meio)} y={y(fixo[meio] / 2)} style={{ fill: "#fff", stroke: "#3b4fd8" }}>fixo</text>
            <text x={x(meio)} y={y(fixo[meio] + historico[meio].liquido / 2)} style={{ fill: "#0b1433", stroke: "#4fc1c6" }}>líquido</text></>}
          <circle cx={x(n - 1)} cy={y(tot[n - 1])} r={5} fill="#fff" />
          <text x={x(n - 1) - 6} y={y(tot[n - 1]) - 12} textAnchor="end" style={{ fill: "#fff", fontWeight: 700 }}>{brlCurto(tot[n - 1])}</text>
          <text x={ml} y={H - 8}>{mesCurto(historico[0].mes)}</text>
          <text x={x(n - 1)} y={H - 8} textAnchor="middle">{mesCurto(historico[n - 1].mes)}</text>
          <text x={W - mr} y={H - 8} textAnchor="end">+{alcance} meses</text>
        </svg>
      </div>
      <div className="flex gap-1.5 flex-wrap mt-2.5">
        {[12, 24, 60].map((a) => (
          <button key={a} className={`chip ${alcance === a ? "chip-on" : ""}`} onClick={() => setAlcance(a)}>{a === 60 ? "5 anos" : a === 12 ? "Próximos 12 meses" : "24 meses"}</button>
        ))}
      </div>
    </>
  );
}
