# Drive: configurar o Cloudflare R2

Os arquivos ficam num bucket **privado** do Cloudflare R2 (≈ US$ 0,015 por GB/mês, sem custo para baixar;
os primeiros 10 GB são grátis). O navegador sobe e baixa direto do R2 por links assinados que valem
poucos minutos; a chave fica só no servidor (Vercel).

## 1. Criar o bucket
1. dash.cloudflare.com → **R2 Object Storage** → ative o R2 (pede um cartão, mas os primeiros 10 GB são grátis).
2. **Create bucket** → nome `estudio-drive` → localização automática → **Create**. Deixe o acesso público **desligado**.

## 2. Liberar o upload pelo navegador (CORS)
No bucket → **Settings** → **CORS policy** → **Add CORS policy** e cole:

```json
[
  {
    "AllowedOrigins": ["https://estudiopessoal.vercel.app"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

(Se usar outro domínio, troque o endereço.)

## 3. Criar a chave de acesso
R2 → **Manage R2 API Tokens** → **Create API token** → permissão **Object Read & Write**, só no bucket
`estudio-drive` → **Create**. Guarde o **Access Key ID** e o **Secret Access Key** (aparece uma vez só).
O **Account ID** aparece na página inicial do R2.

## 4. Variáveis na Vercel
| Variável | Valor |
|---|---|
| `R2_ACCOUNT_ID` | Account ID |
| `R2_ACCESS_KEY_ID` | Access Key ID |
| `R2_SECRET_ACCESS_KEY` | Secret Access Key |
| `R2_BUCKET` | `estudio-drive` |

Depois: rode a migração `0009_drive.sql` no Supabase e faça um novo deploy.

## Trazer do Google Drive ou do iCloud
- **Google Drive:** drive.google.com → selecione as pastas → **Fazer download** (vem em .zip) → descompacte → no Studio, **Enviar pasta**.
  Para tudo de uma vez: takeout.google.com → só "Drive" (ou "Google Fotos").
- **iCloud:** icloud.com/photos → selecione → baixar; ou, no Mac, exporte do app Fotos ("Exportar originais") → **Enviar pasta**.
A estrutura de pastas é mantida.

## Como a IA é usada
- Fotos: o navegador gera uma miniatura (1600 px, JPEG); só ela vai para o Claude (Haiku 5.5), que descreve a cena,
  lê textos visíveis e cria etiquetas. Fotos HEIC fora do Safari sobem sem miniatura e sem IA.
- PDFs (até 30 MB): o Claude identifica o tipo, resume e acha datas de vencimento.
- Pastas com a IA desligada não mandam nada. O reconhecimento de pessoas é manual (campo "Quem aparece").
