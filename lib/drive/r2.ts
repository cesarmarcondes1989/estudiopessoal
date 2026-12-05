import { AwsClient } from "aws4fetch";

// Cloudflare R2 (compatível com S3). Os arquivos ficam num bucket privado: o navegador
// sobe e baixa por links assinados que valem poucos minutos. Só o servidor tem a chave.

function cfg() {
  const conta = process.env.R2_ACCOUNT_ID, id = process.env.R2_ACCESS_KEY_ID, segredo = process.env.R2_SECRET_ACCESS_KEY, bucket = process.env.R2_BUCKET;
  if (!conta || !id || !segredo || !bucket) throw new Error("Configure R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY e R2_BUCKET na Vercel.");
  return { base: `https://${conta}.r2.cloudflarestorage.com/${bucket}`, aws: new AwsClient({ accessKeyId: id, secretAccessKey: segredo, service: "s3", region: "auto" }) };
}

export const r2Configurado = () => Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET);

const caminho = (chave: string) => chave.split("/").map(encodeURIComponent).join("/");

/** Link assinado para PUT (upload direto do navegador) ou GET (ver/baixar). */
export async function linkAssinado(chave: string, metodo: "PUT" | "GET", segundos = 600, opcoes: { baixarComo?: string; tipo?: string } = {}) {
  const { base, aws } = cfg();
  const url = new URL(`${base}/${caminho(chave)}`);
  url.searchParams.set("X-Amz-Expires", String(segundos));
  if (opcoes.baixarComo) url.searchParams.set("response-content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(opcoes.baixarComo)}`);
  if (opcoes.tipo && metodo === "GET") url.searchParams.set("response-content-type", opcoes.tipo);
  const assinado = await aws.sign(new Request(url, { method: metodo }), { aws: { signQuery: true } });
  return assinado.url;
}

export async function apagarObjeto(chave: string) {
  const { base, aws } = cfg();
  const r = await aws.fetch(`${base}/${caminho(chave)}`, { method: "DELETE" });
  if (!r.ok && r.status !== 404) throw new Error(`R2 recusou apagar (${r.status})`);
}

export async function tamanhoObjeto(chave: string): Promise<number | null> {
  const { base, aws } = cfg();
  const r = await aws.fetch(`${base}/${caminho(chave)}`, { method: "HEAD" });
  return r.ok ? Number(r.headers.get("content-length") ?? 0) : null;
}

/** Primeiros bytes de um arquivo (para ler o EXIF sem baixar a foto inteira). */
export async function lerInicio(chave: string, bytes = 512 * 1024): Promise<Uint8Array | null> {
  const { base, aws } = cfg();
  const r = await aws.fetch(`${base}/${caminho(chave)}`, { headers: { Range: `bytes=0-${bytes - 1}` } });
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}

export async function baixarObjeto(chave: string): Promise<Uint8Array | null> {
  const { base, aws } = cfg();
  const r = await aws.fetch(`${base}/${caminho(chave)}`);
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}

export async function gravarObjeto(chave: string, corpo: Uint8Array, tipo: string) {
  // link assinado + fetch comum: o corpo vai inteiro, com Content-Length (o R2 exige; sem ele responde 411)
  const url = await linkAssinado(chave, "PUT", 600);
  const r = await fetch(url, { method: "PUT", body: Buffer.from(corpo), headers: { "Content-Type": tipo, "Content-Length": String(corpo.byteLength) } });
  if (!r.ok) throw new Error(`R2 recusou gravar (${r.status})`);
}
