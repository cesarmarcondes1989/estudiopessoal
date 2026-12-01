/** Extrai a mensagem mais útil de um erro (o cliente do fal guarda o detalhe em `body`). */
export function errorText(e: unknown): string {
  const err = e as { message?: string; status?: number; body?: unknown };
  const body = err?.body ? JSON.stringify(err.body).slice(0, 800) : "";
  const msg = [err?.status ? `HTTP ${err.status}` : "", err?.message || "", body].filter(Boolean).join(" — ");
  return msg || String(e) || "erro desconhecido";
}
