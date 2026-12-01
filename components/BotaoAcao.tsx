"use client";
import { useTransition } from "react";

// Botão pequeno que chama uma Server Action (apagar, arquivar...).
export default function BotaoAcao({ acao, children, confirmar }: { acao: () => Promise<void>; children: React.ReactNode; confirmar?: string }) {
  const [pend, start] = useTransition();
  return (
    <button type="button" className="note hover:text-ink disabled:opacity-50" disabled={pend}
      onClick={() => { if (confirmar && !window.confirm(confirmar)) return; start(() => acao()); }}>
      {pend ? "…" : children}
    </button>
  );
}
