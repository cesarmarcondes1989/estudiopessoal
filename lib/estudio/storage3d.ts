import { db } from "./supabase";

export const BUCKET_3D = "midia";

export function publicUrl3d(path: string): string {
  return db().storage.from(BUCKET_3D).getPublicUrl(path).data.publicUrl;
}

/** URL assinada para alguém (navegador ou worker) subir um arquivo direto no bucket. */
export async function signedUpload3d(path: string): Promise<{ signedUrl: string; token: string; path: string; publicUrl: string }> {
  const { data, error } = await db().storage.from(BUCKET_3D).createSignedUploadUrl(path, { upsert: true });
  if (error || !data) throw new Error(`Supabase Storage: ${error?.message ?? "sem URL"} (rodou o migration-3d.sql?)`);
  return { ...data, publicUrl: publicUrl3d(path) };
}

/** Copia um arquivo de uma URL externa (ex.: fal) para o bucket, para não expirar. */
export async function copyToBucket3d(url: string, path: string, contentType: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Não consegui baixar ${url}: ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const { error } = await db().storage.from(BUCKET_3D).upload(path, buf, { contentType, upsert: true });
  if (error) return url; // se falhar (ex.: arquivo grande demais), fica com o link original
  return publicUrl3d(path);
}
