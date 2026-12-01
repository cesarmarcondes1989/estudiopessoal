# Instruções para agentes

- Interface e mensagens em português do Brasil.
- Next.js 16: o "middleware" se chama `proxy.ts`. Antes de usar uma API do Next, confira a doc em `node_modules/next/dist/docs/`.
- Novo módulo: registre em `lib/modules.ts`, crie a pasta em `app/(studio)/<id>`, marque `pronto: true`.
- Nova tabela: migração nova em `supabase/migrations/NNNN_nome.sql`, com prefixo do módulo, `user_id uuid not null default auth.uid()` e `select public.ep_owner_policy('<tabela>')`. Nunca edite uma migração já aplicada.
- Chaves de API só no servidor. Valores vindos do banco ou do usuário entram no HTML via JSX (nunca `dangerouslySetInnerHTML`).
- Antes de subir: `npx tsc --noEmit`, `npx eslint .` e `npx next build`.
