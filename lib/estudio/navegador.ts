"use client";
// No Studio, a tela lê com a sessão do login (RLS por dono) e escuta o Realtime.
import { supabaseBrowser } from "@/lib/supabase/client";

export function browserDb() {
  return supabaseBrowser();
}
