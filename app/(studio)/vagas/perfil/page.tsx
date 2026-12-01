import { requireUser } from "@/lib/vagas/supabase";
import { getProfile } from "@/lib/vagas/server-data";
import { PerfilClient } from "./PerfilClient";

export const dynamic = "force-dynamic";

export default async function PerfilPage() {
  const { supabase, user } = await requireUser();
  const profile = await getProfile(supabase, user.id);
  return <PerfilClient profile={profile} />;
}
