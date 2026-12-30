# Lumina TV — Guia de Deploy na Nuvem (Online 24h)

O projeto já está empacotado com **`Dockerfile` standalone** e volume persistente `/app/data` (para o banco SQLite + chave criptográfica), pronto para subir em poucos minutos e conectar seu **celular** e **Chromecast com Google TV** de qualquer lugar do mundo!

> **Por que Docker / Railway / Render / VPS em vez de serverless puro?**
> O Lumina TV usa banco SQLite nativo (`node:sqlite`), faz proxy contínuo de streams HLS (`/api/proxy`) e baixa guias XMLTV grandes — plataformas com container persistente rodam tudo isso sem timeout de 10 segundos e com custo baixíssimo (ou plano gratuito).

---

## Opção 1: Railway (mais rápido — ~3 minutos)
1. Acesse [railway.app](https://railway.app) e clique em **New Project → Deploy from GitHub repo**.
2. Selecione `mlacerda97/iptv` — o Railway detecta automaticamente o `Dockerfile`.
3. Em **Volumes**, adicione um volume montado em **`/app/data`** (garante que suas listas e contas nunca se percam entre deploys!).
4. Em **Variables**, adicione:
   - `LUMINA_SECRET_KEY` = uma string aleatória de 32+ caracteres
   - `PORT` = `3000`
5. Em **Settings → Networking**, gere um domínio HTTPS (`https://lumina-tv-xxxx.up.railway.app`).
6. Pronto! Abra o APK no celular ou Chromecast e informe essa URL HTTPS.

---

## Opção 2: Render (com disco persistente)
1. Crie um **Web Service** conectado a `mlacerda97/iptv` escolhendo ambiente **Docker**.
2. Configure **Health Check Path** para `/api/health`.
3. Anexe um **Persistent Disk** montado em `/app/data`.
4. Defina a variável de ambiente `LUMINA_SECRET_KEY`.

---

## Opção 3: VPS Linux própria (Oracle Cloud Free, Hetzner, DigitalOcean, etc.)
```bash
git clone https://github.com/mlacerda97/iptv.git
cd iptv
cp .env.example .env
# Edite .env e coloque uma LUMINA_SECRET_KEY forte
docker compose up -d --build
```
Depois, aponte seu domínio via **Caddy** ou **Nginx + Certbot** para `localhost:3000` para ter HTTPS automático.

---

## Conectando o APK Android / Chromecast no servidor online
1. Abra o APK **Lumina TV** no celular ou Chromecast.
2. Digite a URL HTTPS do seu deploy (ex: `https://lumina-tv-xxxx.up.railway.app`) e clique em **Conectar**.
3. No Chromecast, escolha **Código TV**, e no celular/PC logado vá em **Minhas listas → Parear TV & Devices** e digite o código exibido na TV — o Chromecast entrará automaticamente na sua conta!
