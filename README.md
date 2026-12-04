# Estúdio Pessoal

Um app só para patrimônio, tarefas, criação com IA (Mentimeter, vídeo, imagem, 3D), PDF e vagas de emprego, com a mesma interface e um único banco no Supabase.

O protótipo navegável que guiou o desenho está em [`docs/prototipo.html`](docs/prototipo.html) (e em `/prototipo.html` com o app rodando).

**Stack:** Next.js 16 (App Router) · Tailwind v4 · Supabase (Postgres + Auth + RLS) · Claude API · Vercel

## O que já funciona (fase 1)

- **Login** (Supabase Auth, e-mail e senha). Tudo exige login.
- **Menu lateral + busca (Ctrl K)**, com todos os módulos.
- **Tarefas e captura:** cada tarefa tem detalhamento, data para finalizar (com hora), prioridade, módulo e checklist; clique numa tarefa para editar ou use "+ Nova tarefa". Na captura, escreva qualquer frase ("aportei R$ 5.000 no Tesouro hoje", "ligar pro recrutador amanhã às 10h"). O Claude entende o destino, a data, a hora, o valor, a prioridade e os detalhes; você confirma ou troca o destino. Ações viram tarefas.
- **Patrimônio:** total, líquido, fixo, meses de liberdade (com o líquido rendendo a Selic menos 15% de IR), gráfico com previsão até a meta, de quem é, contas, metas por ano, simulador de saída (cenários recalculados com os saldos de hoje: líquido + FGTS de quem sai + multa de 40% + bens vendidos + verbas + seguro), SELIC/dólar/euro automáticos e milhas. **Fechar o mês** grava o saldo de cada conta. **Importar da planilha** traz o histórico da planilha antiga.
- **PDF** (fase 2): comprimir, separar, juntar e imagens → PDF, tudo no navegador. Código do `pdfcompressor`, isolado em `public/modulos/pdf`.
- **Vagas** (fase 2): perfil com o CV, busca no Google Jobs com IA, quadro de candidaturas, CV sob medida, copiloto e aprendizados das reprovações. Código do `vagascesar`, com tabelas `vaga_*`.
- **Mentimeter** (fase 3): criar enquetes (múltipla escolha, nuvem de palavras, escala 1–5), apresentar em tela cheia com QR code e o público votar pelo celular em `/m/CÓDIGO`, sem login. Ao vivo pelo Supabase Realtime. Código do `mentimeter`, com tabelas `ment_*`.
- **Vídeos** (fase 3): tema → roteiro → personagem → cenas com juiz → trilha e narração → MP4, acompanhando ao vivo; séries com "continuar o enredo". Roda no Workflow da Vercel. Código do `estudio-ia`.
- **Modelos 3D** (fase 3): foto ou texto → .glb com textura, no fal.ai (TRELLIS.2) ou na sua GPU (RunPod). Código do `estudio-ia`.
- **Imagens** (fase 3): texto e referências → imagem (Nano Banana Pro ou FLUX), com galeria.
- **Biblioteca**: tudo o que você gerou num lugar só.
- **Drive**: pastas, upload de arquivos e de pastas inteiras direto para o Cloudflare R2 (privado), visualizador, lixeira e favoritos. O Claude (Haiku 5.5) descreve cada foto e lê cada PDF (tipo, resumo, vencimento); a busca entende frases como "praia no fim de 2024". Dá para desligar a IA por pasta. O GPS das fotos vira o nome do lugar (OpenStreetMap), que entra na busca e nos Filmes, e a aba Mapa mostra as fotos agrupadas no mapa. O agente vê os documentos que vão vencer. Configuração em [docs/DRIVE.md](docs/DRIVE.md). Tabelas `drive_*`.
- **Sono do Apple Watch**: um Atalho do iPhone lê a Análise do Sono do Apple Saúde (fases, e opcionalmente FC em repouso, saturação e respiração) e manda para `/api/saude/apple` com uma chave pessoal gerada na tela Saúde (só o hash fica no banco, tabela `ep_tokens`). Passo a passo na própria tela.
- **Filmes**: você pede em uma frase ("as fotos de San Andreas", "tudo que vivi com a minha mulher"); o Claude procura no Drive pelas descrições, pessoas e datas, escolhe as fotos, escreve título, capítulos e legendas e entra com os pedais do Strava: cada pedal vira uma cena com o traçado da rota se desenhando e os números (km, subida, tempo, FC), além de cartões com totais reais. A prévia roda no Remotion Player; o MP4 é gerado no próprio navegador (`@remotion/web-renderer`) e guardado na pasta Filmes do Drive. Dá para editar legendas, ordem e duração, ou pedir ajustes à IA. Tabela `filme_projetos`.
- **Saúde**: refeições por foto ou texto (o Claude separa os alimentos e marca categorias que importam na asma: laticínio, glúten, sulfitos, fritura…), crises e sintomas com intensidade, remédios, clima e qualidade do ar diários (Open-Meteo) e sono. O cruzamento mostra os "suspeitos": alimentos e condições do ar que aparecem antes das crises mais do que o normal. Tabelas `saude_*`.
- **Atividades**: conexão com o Strava (OAuth, só leitura), histórico completo e pedais novos (ao abrir a tela e na rotina diária). Zonas de FC pela FC máxima do perfil (padrão 177, do teste ergométrico), tempo em cada zona pela série de FC, carga (TRIMP), condicionamento/fadiga/equilíbrio, horas por semana, recordes e plano da semana polarizado que vira tarefas. Pelas regras do Strava, esses dados não passam por IA. Precisa de `STRAVA_CLIENT_ID` e `STRAVA_CLIENT_SECRET`. Tabelas `atv_*`.
- **Agente** (fase 4): conversa com o Claude (Opus 5.5) que consulta os especialistas de cada módulo (tarefas, patrimônio, vagas, criação, Mentimeter, anotações), gera o briefing do dia e transforma sugestões em propostas. Nada muda sem você clicar em Aplicar. Todo dia às 7h17 (Vercel Cron, `vercel.json`) a rotina gera o briefing e propõe uma solução para cada tarefa parada há mais de 2 dias (novo prazo, checklist em passos pequenos, concluir ou criar a etapa que falta); a mesma tarefa só volta a receber proposta depois de 7 dias. Precisa de `CRON_SECRET` na Vercel. Tabelas `ag_*`.

## Colocar no ar

### 1. Supabase (projeto novo)
1. Crie um projeto em [supabase.com](https://supabase.com) (região São Paulo).
2. **SQL Editor → New query**: rode, em ordem, cada arquivo de [`supabase/migrations/`](supabase/migrations/) (`0001_base.sql`, `0002_vagas.sql`…). Cada um pode rodar de novo sem problema.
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
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → service_role key (secreta, só no servidor). Necessária para o Mentimeter |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys. Obrigatória para o Vagas; a captura funciona sem ela, com regras simples |
| `FAL_KEY` | fal.ai → Keys. Obrigatória para Vídeos, Imagens e 3D |
| `BLOB_READ_WRITE_TOKEN` | Opcional: Vercel → Storage → Blob (guarda os vídeos para sempre) |
| `RUNPOD_API_KEY`, `RUNPOD_3D_ENDPOINT_ID` | Opcional: 3D na sua GPU |
| `SERPAPI_KEY` | serpapi.com (plano grátis ~100 buscas/mês). Sem ela, a busca de vagas roda em modo demo |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Cloudflare R2, para o Drive (ver docs/DRIVE.md) |
| `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | strava.com/settings/api (callback domain: o domínio do site) |
| `CRON_SECRET` | Invente uma senha longa (32+ caracteres). A Vercel usa para chamar a rotina diária do agente |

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
