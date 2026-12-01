# Estúdio Pessoal

Um app só para patrimônio, tarefas, criação com IA (Mentimeter, vídeo, imagem, 3D), PDF e carreira (vagas e currículo), com a mesma interface e um único banco no Supabase.

O protótipo navegável que guiou o desenho está em [`docs/prototipo.html`](docs/prototipo.html) (e em `/prototipo.html` com o app rodando).

**Stack:** Next.js 16 (App Router) · Tailwind v4 · Supabase (Postgres + Auth + RLS) · Claude API · Vercel

## O que já funciona (fase 1)

- **Login** (Supabase Auth, e-mail e senha). Tudo exige login.
- **Menu lateral + busca (Ctrl K)**, com todos os módulos.
- **Tarefas e captura:** escreva qualquer frase ("aportei R$ 5.000 no Tesouro hoje", "ligar pro recrutador amanhã às 10h"). O Claude entende o destino, a data, a hora, o valor e a prioridade; você confirma ou troca o destino. Ações viram tarefas.
- **Patrimônio:** total, líquido, fixo, meses de liberdade, gráfico com previsão até a meta, de quem é, contas, metas por ano, simulador de rescisão, SELIC/dólar/euro automáticos e milhas. **Fechar o mês** grava o saldo de cada conta. **Importar da planilha** traz o histórico da planilha antiga.
- Os outros módulos aparecem no menu com a página "em migração".

## Colocar no ar

### 1. Supabase (projeto novo)
1. Crie um projeto em [supabase.com](https://supabase.com) (região São Paulo).
2. **SQL Editor → New query**, cole todo o conteúdo de [`supabase/migrations/0001_base.sql`](supabase/migrations/0001_base.sql) e clique em **Run**. Pode rodar de novo sem problema.
3. **Authentication → Users → Add user → Create new user**: seu e-mail e uma senha, com **Auto Confirm User** marcado.
4. **Authentication → Sign In / Providers**: desligue **Allow new users to sign up** (só você entra).
5. **Project Settings → API**: copie a *Project URL* e a *anon public key*.

### 2. Vercel
1. **Add New → Project** → importe `cesarmarcondes1989/estudiopessoal`.
2. Em **Environment Variables**, cadastre:

| Nome | De onde vem |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → anon public key |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys (opcional: sem ela a captura usa regras simples) |

3. **Deploy**.

### 3. Primeiro uso
1. Entre com o e-mail e a senha do passo 1.3.
2. **Patrimônio → Configurar**: cole o link da planilha Patrimonio_Organizado (ela precisa estar como "qualquer pessoa com o link pode ver"), ajuste o custo de vida e a meta, salve e clique em **Importar da planilha**.

## Rodar local

```bash
cp .env.example .env.local   # preencha
npm install
npm run dev
```

## Próximas fases

Veja [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).
