import { z } from "zod";
import { DESTINOS } from "./modules";

// Tarefa completa, como a tela e o agente enxergam.
export type Subtarefa = { texto: string; feita: boolean };
export type Tarefa = {
  id: number;
  titulo: string;
  notas: string | null;
  modulo: string;
  prioridade: number;
  prazo: string | null;
  hora: string | null;
  concluida: boolean;
  subtarefas: Subtarefa[];
  anexos: number;              // arquivos do Drive ligados à tarefa
};
export const CAMPOS_TAREFA_BASE = "id,titulo,notas,modulo,prioridade,prazo,hora,concluida,subtarefas";
export const CAMPOS_TAREFA = CAMPOS_TAREFA_BASE + ",anexos:tarefa_arquivos(count)";

/** Lista tarefas com a contagem de anexos; se a tabela de anexos ainda não existe (migração 0011
 *  não rodada), cai para a lista sem anexos em vez de mostrar tudo vazio. */
export async function listarTarefas<Q extends { data: unknown; error: unknown }>(montar: (campos: string) => PromiseLike<Q>) {
  const r = await montar(CAMPOS_TAREFA);
  return r.error ? await montar(CAMPOS_TAREFA_BASE) : r;
}

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "data no formato aaaa-mm-dd");
const hora = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "hora no formato HH:MM");

// O que pode ser gravado numa tarefa (tela e agente usam a mesma validação).
export const DadosTarefa = z.object({
  titulo: z.string().trim().min(1, "dê um título").max(200),
  notas: z.string().max(5000).nullable().optional(),
  modulo: z.enum(DESTINOS).optional(),
  prioridade: z.union([z.literal(0), z.literal(1)]).optional(),
  prazo: data.nullable().optional(),
  hora: hora.nullable().optional(),
  subtarefas: z.array(z.object({ texto: z.string().trim().min(1).max(300), feita: z.boolean() })).max(50).optional(),
});
export type DadosTarefa = z.infer<typeof DadosTarefa>;
export const AlteracaoTarefa = DadosTarefa.partial();

export const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export function normalizar(t: Record<string, unknown>): Tarefa {
  return {
    ...(t as Tarefa),
    subtarefas: Array.isArray(t.subtarefas) ? (t.subtarefas as Subtarefa[]) : [],
    anexos: Array.isArray(t.anexos) ? Number((t.anexos[0] as { count?: number })?.count ?? 0) : Number(t.anexos ?? 0),
  };
}
