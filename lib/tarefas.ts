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
};
export const CAMPOS_TAREFA = "id,titulo,notas,modulo,prioridade,prazo,hora,concluida,subtarefas";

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
  };
}
