import type { SupabaseClient } from "@supabase/supabase-js";

// Sem sessão (rotina diária), o servidor usa a chave secreta, que ignora o RLS.
// Este invólucro devolve um cliente que só enxerga e só grava dados de um usuário:
// toda leitura ganha "user_id = <usuário>" e toda escrita leva o user_id.
export function comoUsuario(admin: SupabaseClient, userId: string): SupabaseClient {
  const comDono = (v: unknown) => (Array.isArray(v) ? v.map((x) => ({ ...x, user_id: userId })) : { ...(v as object), user_id: userId });
  return {
    from(tabela: string) {
      const t = admin.from(tabela);
      return {
        select: (...a: Parameters<typeof t.select>) => t.select(...a).eq("user_id", userId),
        insert: (v: unknown, o?: object) => t.insert(comDono(v) as never, o as never),
        upsert: (v: unknown, o?: object) => t.upsert(comDono(v) as never, o as never),
        update: (v: unknown) => t.update(v as never).eq("user_id", userId),
        delete: () => t.delete().eq("user_id", userId),
      };
    },
  } as unknown as SupabaseClient;
}

/** Cliente para trabalho depois da resposta (after): chave do servidor presa ao usuário quando
 *  ela existe; senão, a própria sessão do usuário (vale enquanto o login estiver ativo). */
export function clienteParaDepois(sessao: SupabaseClient, userId: string, admin: () => SupabaseClient): SupabaseClient {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ? comoUsuario(admin(), userId) : sessao;
}
