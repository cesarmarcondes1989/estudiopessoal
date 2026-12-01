import Shell from "@/components/Shell";
import { supabaseServer } from "@/lib/supabase/server";

export default async function StudioLayout({ children }: { children: React.ReactNode }) {
  const supabase = await supabaseServer();
  const { count } = await supabase.from("tarefas").select("id", { count: "exact", head: true }).eq("concluida", false);
  return <Shell abertas={count ?? 0}>{children}</Shell>;
}
