"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

// Briefing do dia: o agente passa por todos os módulos e resume o que importa hoje.
export default function Briefing({ texto, quando }: { texto: string | null; quando: string | null }) {
  const router = useRouter();
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function gerar() {
    setGerando(true); setErro(null);
    try {
      const r = await fetch("/api/agente/briefing", { method: "POST" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro);
      router.refresh();
    } catch (e) { setErro((e as Error).message || "Não consegui gerar agora."); }
    finally { setGerando(false); }
  }
  return (
    <div>
      {texto ? <p className="whitespace-pre-wrap leading-relaxed">{texto}</p>
        : <p className="note">Ainda sem briefing hoje. O agente consulta todos os módulos e traz o que importa, em menos de um minuto.</p>}
      <div className="flex items-center gap-3 mt-3">
        <button className={texto ? "btn-g" : "btn"} onClick={gerar} disabled={gerando}>{gerando ? "Consultando os módulos…" : texto ? "Refazer" : "Gerar briefing"}</button>
        {quando && <span className="note">gerado às {quando}</span>}
      </div>
      {erro && <p className="note dn mt-2">{erro}</p>}
    </div>
  );
}
