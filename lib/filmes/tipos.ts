import { z } from "zod";

// Roteiro de um filme: o que o Claude devolve e o que o Remotion desenha.
export const CenaFoto = z.object({ tipo: z.literal("foto"), arquivo_id: z.string().uuid(), legenda: z.string().max(120).nullable().optional(), segundos: z.number().min(1.5).max(8) });
export const CenaTitulo = z.object({ tipo: z.literal("titulo"), texto: z.string().min(1).max(80), sub: z.string().max(120).nullable().optional(), segundos: z.number().min(1.5).max(6) });
export const CenaNumero = z.object({ tipo: z.literal("numero"), valor: z.string().min(1).max(20), rotulo: z.string().min(1).max(80), segundos: z.number().min(1.5).max(6) });
// pedal do Strava: o servidor completa nome, números e o traçado (pontos 0..1) a partir do id
export const CenaPedal = z.object({
  tipo: z.literal("pedal"), atividade_id: z.number().int(), legenda: z.string().max(120).nullable().optional(), segundos: z.number().min(2).max(8),
  nome: z.string().max(200), data: z.string().max(40), km: z.number(), elevacao: z.number(), tempo: z.string().max(20), fc: z.number().nullable(),
  pontos: z.array(z.tuple([z.number(), z.number()])).max(400),
});
export const Cena = z.discriminatedUnion("tipo", [CenaFoto, CenaTitulo, CenaNumero, CenaPedal]);
export const Roteiro = z.object({
  titulo: z.string().min(1).max(80),
  subtitulo: z.string().max(120).nullable().optional(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#f7e463"),
  cenas: z.array(Cena).min(2).max(60),
  encerramento: z.string().max(120).nullable().optional(),
});
export type Cena = z.infer<typeof Cena>;
export type Roteiro = z.infer<typeof Roteiro>;

export const FPS = 30;
export const TAMANHO = { vertical: { width: 1080, height: 1920 }, horizontal: { width: 1920, height: 1080 } } as const;
export type Formato = keyof typeof TAMANHO;
export const ABERTURA_S = 2.5, FECHO_S = 2.5, TRANSICAO_F = 12;

export function duracaoFrames(r: Roteiro) {
  // igual à montagem em Filme.tsx: cada cena arredondada em quadros
  return ABERTURA_S * FPS + r.cenas.reduce((t, c) => t + Math.round(c.segundos * FPS), 0) + FECHO_S * FPS;
}
