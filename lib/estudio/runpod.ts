// Chamadas à API do RunPod Serverless (só no servidor).

function cfg() {
  const key = process.env.RUNPOD_API_KEY;
  const endpoint = process.env.RUNPOD_3D_ENDPOINT_ID;
  if (!key || !endpoint) throw new Error("Faltam RUNPOD_API_KEY / RUNPOD_3D_ENDPOINT_ID nas variáveis de ambiente.");
  return { key, base: `https://api.runpod.ai/v2/${endpoint}` };
}

export type RunpodStatus = {
  id: string;
  status: "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED" | "TIMED_OUT";
  delayTime?: number;
  executionTime?: number;
  output?: Record<string, unknown> & { ok?: boolean; error?: string };
  error?: string;
};

export async function runpodRun(input: Record<string, unknown>): Promise<string> {
  const { key, base } = cfg();
  const r = await fetch(`${base}/run`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ input, policy: { executionTimeout: 1_800_000 } }),
  });
  const d = await r.json();
  if (!r.ok || !d.id) throw new Error(`RunPod recusou o pedido: ${JSON.stringify(d).slice(0, 300)}`);
  return d.id as string;
}

export async function runpodStatus(jobId: string): Promise<RunpodStatus> {
  const { key, base } = cfg();
  const r = await fetch(`${base}/status/${jobId}`, { headers: { authorization: `Bearer ${key}` }, cache: "no-store" });
  return (await r.json()) as RunpodStatus;
}
