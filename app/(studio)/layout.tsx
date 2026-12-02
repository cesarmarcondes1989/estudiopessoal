import Shell from "@/components/Shell";
import { supabaseServer } from "@/lib/supabase/server";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const supabase = await supabaseServer();
  const [{ count }, { count: propostas }] = await Promise.all([
    supabase.from("tarefas").select("id", { count: "exact", head: true }).eq("concluida", false),
    supabase.from("ag_propostas").select("id", { count: "exact", head: true }).eq("status", "pendente"),
  ]);
  return <Shell abertas={count ?? 0} propostas={propostas ?? 0}>{children}</Shell>;
}
