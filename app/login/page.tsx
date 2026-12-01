"use client";
import { useActionState } from "react";
import { entrar } from "./actions";

export default function Login() {
  const [erro, acao, pendente] = useActionState(entrar, null);
  return (
    <main className="min-h-full grid place-items-center px-4 py-10">
      <form action={acao} className="card w-full max-w-sm">
        <div className="flex items-center gap-3 mb-6">
          <i className="block w-8 h-8 rounded-lg" style={{ background: "conic-gradient(from 200deg,#3b4fd8,#4fc1c6,#f7e463,#e8452c,#3b4fd8)" }} />
          <h1 className="text-2xl font-extrabold">Estúdio Pessoal</h1>
        </div>
        <label className="lbl" htmlFor="email">E-mail</label>
        <input className="in" id="email" name="email" type="email" autoComplete="email" required />
        <label className="lbl" htmlFor="senha">Senha</label>
        <input className="in" id="senha" name="senha" type="password" autoComplete="current-password" required />
        {erro && <p className="mt-3 text-sm dn">{erro}</p>}
        <button className="btn w-full mt-5" disabled={pendente}>{pendente ? "Entrando…" : "Entrar"}</button>
        <p className="note mt-4">O usuário é criado uma vez no painel do Supabase (Authentication → Users).</p>
      </form>
    </main>
  );
}
