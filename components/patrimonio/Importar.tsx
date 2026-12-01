"use client";
import { useActionState } from "react";
import { importarPlanilha } from "@/app/(studio)/patrimonio/actions";

export default function Importar({ temPlanilha }: { temPlanilha: boolean }) {
  const [msg, acao, pend] = useActionState(importarPlanilha, null);
  return (
    <form action={acao} className="mt-3">
      <button className="btn" disabled={pend || !temPlanilha}>{pend ? "Importando…" : "Importar da planilha"}</button>
      {!temPlanilha && <p className="note mt-2">Salve o link da planilha acima primeiro.</p>}
      {msg && <p className={`note mt-2 ${msg.startsWith("Erro") || msg.startsWith("Salve") ? "dn" : "up"}`}>{msg}</p>}
      <p className="note mt-2">Pode rodar de novo quando quiser: atualiza o histórico e os saldos sem duplicar contas.</p>
    </form>
  );
}
