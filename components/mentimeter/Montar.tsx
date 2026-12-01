"use client";
import dynamic from "next/dynamic";
import "./menti.css";

// As telas do Mentimeter usam sessionStorage/window desde o primeiro render,
// então rodam só no navegador (ssr: false), dentro do escopo de CSS .mod-menti.
const telas = {
  painel: dynamic(() => import("./Dashboard"), { ssr: false }),
  criar: dynamic(() => import("./CreatePoll"), { ssr: false }),
  apresentar: dynamic(() => import("./HostRoom"), { ssr: false }),
  publico: dynamic(() => import("./JoinRoom"), { ssr: false }),
};
const Auth = dynamic(() => import("@/lib/mentimeter/auth").then((m) => m.AuthProvider), { ssr: false });

export default function Montar({ tela }: { tela: keyof typeof telas }) {
  const Tela = telas[tela];
  return (
    <div className="mod-menti">
      {tela === "publico" ? <Tela /> : <Auth><Tela /></Auth>}
    </div>
  );
}
