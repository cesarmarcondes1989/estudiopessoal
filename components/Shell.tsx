"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { GRUPOS, MODULOS } from "@/lib/modules";
import { sair } from "@/app/login/actions";

export default function Shell({ children, abertas, propostas = 0 }: { children: React.ReactNode; abertas: number; propostas?: number }) {
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [pal, setPal] = useState(false);
  const [q, setQ] = useState("");

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setQ(""); setPal(true); }
      if (e.key === "Escape") setPal(false);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  const achados = useMemo(() => MODULOS.filter((m) => m.nome.toLowerCase().includes(q.toLowerCase())), [q]);
  const ativo = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <div className="min-h-full md:grid md:grid-cols-[232px_1fr]">
      <nav
        className={`bg-rail border-r border-line px-3 py-5 overflow-y-auto fixed inset-y-0 left-0 w-[75%] max-w-[280px] z-40 transition-transform md:sticky md:top-0 md:h-screen md:w-auto md:max-w-none md:translate-x-0 ${menu ? "translate-x-0" : "-translate-x-[105%]"}`}
      >
        <div className="flex items-center gap-2.5 px-2.5 pb-4 font-display text-[19px] font-extrabold">
          <i className="block w-[26px] h-[26px] rounded-[7px]" style={{ background: "conic-gradient(from 200deg,#3b4fd8,#4fc1c6,#f7e463,#e8452c,#3b4fd8)" }} />
          Estúdio Pessoal
        </div>
        {GRUPOS.map((g) => (
          <div key={g}>
            <div className="text-xs text-mut px-2.5 pt-3.5 pb-1.5">{g}</div>
            {MODULOS.filter((m) => m.grupo === g).map((m) => (
              <Link key={m.id} href={m.href} onClick={() => setMenu(false)}
                className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[9px] font-medium ${ativo(m.href) ? "bg-blue" : "hover:bg-bg3"}`}>
                <span className="w-2 h-2 rounded-[2px] flex-none" style={{ background: m.cor }} />
                {m.nome}
                {m.id === "tarefas" && abertas > 0 && <em className="not-italic ml-auto text-[11px] bg-bg3 text-mut px-2 rounded-full">{abertas}</em>}
                {!m.pronto && <em className="not-italic ml-auto text-[11px] text-mut">em breve</em>}
                {m.id === "agente" && propostas > 0 && <em className="not-italic ml-auto text-[11px] bg-yel text-bg font-bold px-2 rounded-full">{propostas}</em>}
              </Link>
            ))}
          </div>
        ))}
        <form action={sair} className="px-2.5 pt-6"><button className="note hover:text-ink">Sair</button></form>
      </nav>
      {menu && <div className="fixed inset-0 bg-black/40 z-30 md:hidden" onClick={() => setMenu(false)} />}

      <main className="w-full max-w-[1320px] px-[max(4vw,16px)] pt-5 pb-16">
        <div className="flex items-center gap-3 mb-5">
          <button className="btn-g md:hidden" aria-label="Abrir menu" onClick={() => setMenu(true)}>☰</button>
          <button onClick={() => { setQ(""); setPal(true); }}
            className="ml-auto flex items-center gap-2 bg-bg2 border border-line rounded-[10px] px-3 py-2 text-mut flex-1 md:flex-none md:min-w-[240px]">
            Buscar ou ir para… <kbd className="ml-auto text-xs border border-line rounded px-1.5">Ctrl K</kbd>
          </button>
        </div>
        {children}
      </main>

      {pal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex justify-center items-start px-4 pt-[12vh]" onClick={() => setPal(false)}>
          <div className="bg-bg2 border border-line rounded-[14px] w-full max-w-[560px] p-2.5" onClick={(e) => e.stopPropagation()}>
            <input autoFocus className="in" placeholder="Digite: patrimônio, tarefas, vagas…" value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && achados[0]) { router.push(achados[0].href); setPal(false); } }} />
            {achados.map((m, i) => (
              <Link key={m.id} href={m.href} onClick={() => setPal(false)}
                className={`block px-3 py-2.5 rounded-lg hover:bg-bg3 ${i === 0 ? "bg-bg3" : ""}`}>{m.nome}</Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
