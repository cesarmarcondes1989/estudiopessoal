# Arquitetura do Estúdio Pessoal

## Princípios
- **Um app, um banco.** Cada ferramenta é um módulo dentro do mesmo Next.js e do mesmo projeto Supabase. Nada de conta nova por ferramenta.
- **Mesma cara em tudo.** Tokens e componentes em `app/globals.css` (classes `card`, `btn`, `chip`, `in`, `row`…). A linguagem visual é a do protótipo (`docs/prototipo.html`).
- **Chaves só no servidor.** Toda chamada a IA (Claude, fal.ai, ElevenLabs, RunPod…) passa por rota de API ou Server Action. Nenhuma chave no navegador.
- **Login + RLS em tudo.** Toda tabela tem `user_id` (padrão `auth.uid()`) e a política "dono" (`ep_owner_policy`).

## Organização
| Onde | O quê |
|---|---|
| `lib/modules.ts` | Registro dos módulos: menu, busca, destinos da captura e páginas "em migração". |
| `app/(studio)/…` | Páginas com o menu lateral (exigem login). |
| `app/(studio)/[modulo]` | Página "em migração" para módulos ainda não trazidos. Quando um módulo fica pronto, ele ganha a própria pasta e `pronto: true`. |
| `app/api/…` | Rotas de API (captura; depois geração, webhooks). |
| `lib/supabase/` | Clientes do Supabase (servidor e navegador). |
| `proxy.ts` | Renova a sessão e manda quem não está logado para `/login`. |
| `supabase/migrations/` | Migrações numeradas. Rode em ordem no SQL Editor. |

## Banco
Um schema (`public`) com **prefixo por módulo**, para não exigir configuração extra no Supabase:

| Prefixo | Módulo |
|---|---|
| — | `tarefas`, `capturas` (núcleo) |
| `pat_` | Patrimônio |
| `ment_` | Mentimeter (fase 3) |
| `midia_` | Fila de geração e Biblioteca: vídeo, imagem, 3D (fase 3) |
| `vaga_` | Vagas (fase 2) |
| `ag_` | Agente supervisor: `ag_conversas`, `ag_propostas`, `ag_briefings` |

Rotas públicas futuras (sem login, com token próprio): `/m/[codigo]` para o público votar no Mentimeter.

## Fases
1. **Base** (pronto): login, menu, captura e tarefas, Patrimônio com importação da planilha.
2. **Ferramentas e carreira:** PDF (pronto, isolado em `public/modulos/pdf`), Vagas (pronto, `app/(studio)/vagas` + `app/api/vagas` + `lib/vagas`). O módulo Currículo foi descartado: o CV sob medida do Vagas cobre o uso.
3. **Criação:** Mentimeter (pronto: telas em `components/mentimeter` com adaptadores em `lib/mentimeter`, API em `app/api/mentimeter`, público em `/m`), Vídeos e 3D (prontos: `app/(studio)/video`, `app/(studio)/3d`, `app/api/video`, `app/api/3d`, `lib/estudio`, `workflows/make-video`), Imagens (pronto, novo: `app/(studio)/imagem`, `app/api/imagem`) e Biblioteca (pronta). Pendente: fila de geração única no Início e teto de gasto mensal.
4. **Agente supervisor** (pronto): `lib/agente/supervisor.ts` roda o loop do Claude no servidor, com o login do usuário (RLS). As ferramentas `ver_*` em `lib/agente/ferramentas.ts` são os especialistas de cada módulo (só leitura); as `propor_*` só gravam em `ag_propostas`, e a mudança acontece em `decidirProposta` (`app/actions.ts`) quando você aprova. Para ensinar um módulo novo ao agente, crie um `ver_<modulo>` ali. A rotina diária (`app/api/agente/rotina`, agendada em `vercel.json`) roda sem sessão: usa a service role embrulhada em `lib/agente/escopo.ts`, que força `user_id` em toda leitura e escrita. A escolha das tarefas paradas fica em `lib/agente/diario.ts`.

## Como um módulo trazido de outro repositório entra
- **Ferramenta só de navegador** (ex.: PDF): copiada inteira para `public/modulos/<id>/`, com `studio.css` (cores do Studio) e `studio.js` (avisa a altura), exibida por `components/ModuloEmbutido`. Roda num quadro próprio: se quebrar, o resto segue.
- **App com servidor** (ex.: Vagas): código em `app/(studio)/<id>`, `app/api/<id>` e `lib/<id>`, usando o login do Studio (`requireUser`) e tabelas com prefixo. As cores originais ficam isoladas num escopo `.mod-<id>` em `globals.css`.

## Captura ("Anotar qualquer coisa")
`POST /api/captura` devolve o que foi entendido (destino, tipo, prazo, hora, valor, prioridade) usando o Claude Haiku; sem `ANTHROPIC_API_KEY`, usa regras simples (`lib/captura.ts`). Nada é gravado até você confirmar (`confirmarCaptura` em `app/actions.ts`). Cada módulo novo deve entrar em `DESTINOS` e, quando fizer sentido, criar o registro dele a partir da captura.
