"use client";
// Mesmo Supabase do Studio: o apresentador usa a sessão do login do Studio;
// o público (sem login) só escuta ment_eventos pelo Realtime.
import { supabaseBrowser } from "@/lib/supabase/client";

export const supabase = supabaseBrowser();
