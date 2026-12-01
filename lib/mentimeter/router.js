"use client";
// Adaptador: as telas do Mentimeter foram escritas com react-router (HashRouter).
// Aqui viram rotas do Next, com os mesmos nomes de função.
import { useState } from "react";
import { useParams as useNextParams, usePathname, useRouter } from "next/navigation";

const MAPA = [
  [/^\/dashboard$/, "/mentimeter"],
  [/^\/create$/, "/mentimeter/criar"],
  [/^\/host\/(.+)$/, "/mentimeter/apresentar/$1"],
  [/^\/play\/(.+)$/, "/m/$1"],
  [/^\/join$/, "/m"],
  [/^\/auth$/, "/login"],
];

export function traduzir(caminho, base) {
  for (const [re, destino] of MAPA) if (re.test(caminho)) return caminho.replace(re, destino);
  return caminho === "/" ? base : caminho;
}

const chave = (p) => "menti:state:" + p;

export function useNavigate() {
  const router = useRouter();
  const path = usePathname();
  const base = path.startsWith("/m/") || path === "/m" ? "/m" : "/mentimeter";
  return (caminho, opcoes) => {
    const destino = traduzir(caminho, base);
    try {
      if (opcoes?.state) sessionStorage.setItem(chave(destino), JSON.stringify(opcoes.state));
      else sessionStorage.removeItem(chave(destino));
    } catch { /* sessionStorage indisponível */ }
    router.push(destino);
  };
}

export function useLocation() {
  const pathname = usePathname();
  const [state] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(chave(pathname)) || "null"); } catch { return null; }
  });
  return { pathname, state };
}

export function useParams() {
  return useNextParams();
}
