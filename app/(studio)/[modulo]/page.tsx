import { notFound } from "next/navigation";
import Head from "@/components/Head";
import { MODULOS } from "@/lib/modules";

const FASE: Record<string, string> = {
  pdf: "Fase 2", vagas: "Fase 2", mentimeter: "Fase 3",
  video: "Fase 3", imagem: "Fase 3", "3d": "Fase 3", biblioteca: "Fase 3", agente: "Fase 4",
};

// só os módulos listados; qualquer outro endereço (ex.: /favicon.ico) é 404 direto
export const dynamicParams = false;

export function generateStaticParams() {
  return MODULOS.filter((m) => !m.pronto).map((m) => ({ modulo: m.id }));
}

export default async function EmMigracao({ params }: { params: Promise<{ modulo: string }> }) {
  const { modulo } = await params;
  const m = MODULOS.find((x) => x.id === modulo && !x.pronto);
  if (!m) notFound();
  return (
    <>
      <Head titulo={m.nome} sub={m.resumo} />
      <div className="card max-w-xl">
        <div className="card-t">{FASE[m.id] ?? "Em breve"} <small>em migração</small></div>
        {m.origem
          ? <p>O backend vem do repositório <b>{m.origem}</b>, que já funciona. Ele entra aqui com a mesma cara do resto do Studio e no mesmo banco.</p>
          : <p>Este módulo é novo e nasce direto aqui.</p>}
        <a href={`/prototipo.html#${m.id}`} className="btn-g inline-block mt-4">Ver no protótipo</a>
      </div>
    </>
  );
}
