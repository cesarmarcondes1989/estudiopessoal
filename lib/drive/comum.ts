import { hojeSP } from "@/lib/tarefas";

export const MAX_ARQUIVO = 5 * 1024 * 1024 * 1024; // 5 GB por arquivo (limite de um PUT no R2)

/** Nome seguro para o caminho no R2 (o nome original fica no banco). */
export function nomeSeguro(nome: string) {
  const base = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").slice(-120);
  return base || "arquivo";
}

export type TipoArquivo = "foto" | "video" | "documento" | "outro";
export function tipoDe(mime: string, nome = ""): TipoArquivo {
  if (mime.startsWith("image/")) return "foto";
  if (mime.startsWith("video/")) return "video";
  if (mime === "application/pdf" || /officedocument|msword|ms-excel|ms-powerpoint|text\/|rtf|opendocument/.test(mime) || /\.(pdf|docx?|xlsx?|pptx?|txt|csv|odt)$/i.test(nome)) return "documento";
  return "outro";
}

export const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
export { hojeSP };

export function tamanhoBR(b: number) {
  if (b < 1024) return `${b} B`;
  const u = ["KB", "MB", "GB", "TB"]; let i = -1; let v = b;
  do { v /= 1024; i++; } while (v >= 1024 && i < u.length - 1);
  return `${v.toLocaleString("pt-BR", { maximumFractionDigits: v < 10 ? 1 : 0 })} ${u[i]}`;
}
