import { fal } from "@fal-ai/client";

let configured = false;
function client() {
  if (!configured) {
    if (!process.env.FAL_KEY) throw new Error("Falta FAL_KEY nas variáveis de ambiente.");
    fal.config({ credentials: process.env.FAL_KEY });
    configured = true;
  }
  return fal;
}

export { ENDPOINTS } from "./endpoints";

export async function falSubmit(endpoint: string, input: Record<string, unknown>): Promise<string> {
  const { request_id } = await client().queue.submit(endpoint, { input });
  return request_id;
}

export type FalStatus = { done: boolean; state: string; position?: number };

export async function falStatus(endpoint: string, requestId: string): Promise<FalStatus> {
  const s = (await client().queue.status(endpoint, { requestId, logs: false })) as {
    status: string;
    queue_position?: number;
  };
  return { done: s.status === "COMPLETED", state: s.status, position: s.queue_position };
}

export async function falResult<T = Record<string, unknown>>(endpoint: string, requestId: string): Promise<T> {
  const r = await client().queue.result(endpoint, { requestId });
  return r.data as T;
}

/** Chamada curta (ferramentas de ffmpeg, extração de frame): espera o resultado direto. */
export async function falRun<T = Record<string, unknown>>(endpoint: string, input: Record<string, unknown>): Promise<T> {
  const r = await client().subscribe(endpoint, { input });
  return r.data as T;
}
