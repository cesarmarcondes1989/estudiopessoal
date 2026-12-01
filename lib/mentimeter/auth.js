"use client";
// Adaptador do AuthContext original, usando o login do Studio.
import { createContext, createElement, useContext, useEffect, useState } from "react";
import { supabase } from "./supabase";

const Ctx = createContext({ user: null, loading: true, signOut: async () => {} });

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => { setUser(data.user ?? null); setLoading(false); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null));
    return () => subscription.unsubscribe();
  }, []);
  const value = { user, loading, signOut: () => supabase.auth.signOut(), recoveryMode: false, clearRecoveryMode: () => {} };
  return createElement(Ctx.Provider, { value }, loading ? null : children);
}

export function useAuth() {
  return useContext(Ctx);
}
