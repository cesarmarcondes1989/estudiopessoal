"use client";
import { useEffect, useRef, useState } from "react";

// Mostra uma ferramenta isolada (public/modulos/<id>/) dentro do Studio.
// A ferramenta roda no próprio quadro: se ela quebrar, o resto do app segue funcionando.
// Ela avisa a altura do conteúdo por postMessage (studio.js) e o quadro acompanha.
export default function ModuloEmbutido({ src, titulo, alturaMin = 600 }: { src: string; titulo: string; alturaMin?: number }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [h, setH] = useState(alturaMin);
  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== ref.current?.contentWindow) return;
      if (e.data?.estudio === "altura" && typeof e.data.h === "number") setH(Math.max(alturaMin, Math.ceil(e.data.h) + 8));
    };
    addEventListener("message", ouvir);
    return () => removeEventListener("message", ouvir);
  }, [alturaMin]);
  return <iframe ref={ref} src={src} title={titulo} className="w-full block border-0" style={{ height: h }} />;
}
