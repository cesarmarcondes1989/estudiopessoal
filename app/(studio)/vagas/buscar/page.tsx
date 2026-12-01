import { requireUser } from "@/lib/vagas/supabase";
import { getProfile } from "@/lib/vagas/server-data";
import { BuscarClient } from "./BuscarClient";

export const dynamic = "force-dynamic";

export default async function BuscarPage() {
  const { supabase, user } = await requireUser();
  const profile = await getProfile(supabase, user.id);

  const { data: saved } = await supabase.from("vaga_vagas").select("id, external_id");
  const { data: apps } = await supabase.from("vaga_candidaturas").select("id, job_id");
  const appByJob = new Map((apps ?? []).map((a) => [a.job_id as string, a.id as string]));
  const savedMap: Record<string, string> = {};
  for (const j of saved ?? []) {
    const appId = appByJob.get(j.id as string);
    if (appId) savedMap[j.external_id as string] = appId;
  }

  return <BuscarClient roles={profile?.suggested_roles ?? []} prefs={profile?.search_prefs ?? null} last={profile?.last_search ?? null} savedMap={savedMap} />;
}
