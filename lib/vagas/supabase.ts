import { supabaseServer } from "@/lib/supabase/server";

// No Estúdio Pessoal o Vagas usa o login do Studio: as tabelas vaga_* têm RLS por dono.
// Mantém o mesmo formato { supabase, user } que as rotas do vagascesar já usavam.
export { supabaseServer };

export async function requireUser() {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sessão expirada. Entre de novo.");
  return { supabase, user: { id: user.id } } as const;
}
