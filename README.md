# Lumina TV — Protótipo UI/UX & Arquitetura IPTV

Protótipo funcional de player IPTV & Streaming inspirado em **Apple TV+** e **Netflix**, projetado para **Web**, **Android Mobile** e **Android TV / Chromecast com Google TV** (pronto para empacotamento APK via Capacitor).

## Documentação
- Arquitetura, banco de dados e fluxos: [`docs/ARQUITETURA.md`](./docs/ARQUITETURA.md)
- Guia do APK Android (Celular + Chromecast Google TV): [`docs/ANDROID_APK.md`](./docs/ANDROID_APK.md)
- Guia de Deploy na Nuvem (Railway, Render, VPS Docker): [`docs/DEPLOY.md`](./docs/DEPLOY.md)

## O que já funciona
- **Início Cinematográfico (Apple TV+ / Netflix):** Destaque em tela cheia com troca automática, letreiro próprio por título, *Continuar assistindo* com barra de progresso, *Ao vivo agora*, ranking dos mais bem avaliados, *Minha lista* e trilhos de Filmes e Séries.
- **TV ao Vivo & Guia EPG Real (XMLTV):** Parser de arquivos `.xml` e `.xml.gz` com atualização em tempo real (*Agora* e *A seguir*), **lista virtualizada** para 25.000+ canais sem travar e **mini-player HLS real**.
- **Player Imersivo (OSD Apple TV):** Reprodução HLS real (`hls.js`) com fallback automático para **Proxy HLS (`/api/proxy`)** sem CORS, controles com auto-hide, **Gaveta de Zapping Rápido (`C`)**, troca de canais por setas (`↑`/`↓`), PiP e tela cheia (`F`).
- **Painel Web & Listas:** Importador real de listas **M3U/M3U8** (texto, upload `.m3u` ou URL server-side), cliente **Xtream Codes** real (`player_api.php` com canais ao vivo, filmes, séries e episódios sob demanda), guia EPG XMLTV, ocultação/PIN de categorias e **Pareamento de TV por código de 6 dígitos**.
- **Backend Real & Persistência Local:** Banco SQLite nativo (`data/lumina.db` via `node:sqlite`) com busca/paginação indexada (`/api/catalog`) e senhas Xtream criptografadas com **AES-256-GCM**.
- **Navegação D-Pad & APK Android/Chromecast:** Motor espacial `↑ ↓ ← →` / `Enter` / `Voltar`, **Modo TV** ativado automaticamente no Chromecast com Google TV, projeto nativo **Capacitor (`android/`)** com `LEANBACK_LAUNCHER` e build automático de `.apk` no GitHub Actions.

## Imagens de demonstração
As imagens são carregadas direto da origem (ver [`src/data/artwork.ts`](./src/data/artwork.ts)): cenas de *Tears of Steel*, *Sintel* e *Big Buck Bunny* são da Blender Foundation (CC BY 3.0) e as demais do Unsplash. Antes de publicar, hospede cópias próprias. Sem imagem, a interface usa as cores do título ou canal.

## Como rodar localmente

```bash
npm install
npm run dev
```

Acesse `http://localhost:3000`.
