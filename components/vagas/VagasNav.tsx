"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/vagas", label: "Minhas vagas" },
  { href: "/vagas/perfil", label: "1 · Perfil" },
  { href: "/vagas/buscar", label: "2 · Buscar vagas" },
];

export default function VagasNav() {
  const path = usePathname();
  const ativo = (h: string) => (h === "/vagas" ? path === "/vagas" || path.startsWith("/vagas/candidatura") : path.startsWith(h));
  return (
    <nav aria-label="Vagas" className="no-print flex gap-1.5 flex-wrap mb-5">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} className={`chip ${ativo(n.href) ? "chip-on" : ""}`}>{n.label}</Link>
      ))}
    </nav>
  );
}
