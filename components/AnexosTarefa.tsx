"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { anexosDaTarefa, vincularTarefa } from "@/app/(studio)/drive/actions";

type Anexo = { id: string; nome: string; mime: string; mini: string | null };

// No editor da tarefa: arquivos do Drive ligados a ela (toque abre o arquivo).
export default function AnexosTarefa({ tarefaId }: { tarefaId: number }) {
  const [anexos, setAnexos] = useState<Anexo[] | null>(null);
  useEffect(() => { anexosDaTarefa(tarefaId).then(setAnexos).catch(() => setAnexos([])); }, [tarefaId]);
  const tirar = async (id: string) => { setAnexos((l) => l?.filter((a) => a.id !== id) ?? null); await vincularTarefa(id, tarefaId, false).catch(() => {}); };

  return (
    <div className="mb-4">
      <label className="note">Anexos {anexos?.length ? `· ${anexos.length}` : ""}</label>
      {anexos === null ? <p className="note">carregando…</p> : anexos.length === 0 ? (
        <p className="note">Nenhum arquivo. Para anexar, abra a foto ou o documento no <Link href="/drive" className="text-teal font-semibold">Drive</Link> e use “Associar a uma tarefa”.</p>
      ) : (
        <div className="grid gap-2 mt-1 [grid-template-columns:repeat(auto-fill,minmax(110px,1fr))]">
          {anexos.map((a) => (
            <div key={a.id} className="relative rounded-[10px] overflow-hidden border border-line bg-bg3">
              <a href={`/api/drive/arquivo/${a.id}`} target="_blank" rel="noopener" className="block">
                <div className="aspect-square flex items-center justify-center overflow-hidden">
                  {a.mini
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={a.mini} alt={a.nome} className="w-full h-full object-cover" />
                    : <span className="text-3xl" aria-hidden>{a.mime === "application/pdf" ? "📄" : a.mime.startsWith("video/") ? "🎬" : "📦"}</span>}
                </div>
                <div className="px-1.5 py-1 text-[12px] truncate">{a.nome}</div>
              </a>
              <button type="button" onClick={() => tirar(a.id)} aria-label={`Tirar ${a.nome} da tarefa`}
                className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/55 text-white text-xs">✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
