# Lumina TV — Protótipo UI/UX & Arquitetura IPTV

Protótipo funcional de player IPTV & Streaming inspirado em **Apple TV+** e **Netflix**, projetado para **Web**, **Android Mobile** e **Android TV / Chromecast com Google TV** (pronto para empacotamento APK via Capacitor).

## Documentação de Arquitetura
Veja o planejamento completo — incluindo arquitetura de sistema, modelagem de banco de dados (PostgreSQL), fluxo de pareamento de TV por código de 6 dígitos, mapa de telas e estratégia Android TV/ExoPlayer — em:
- [`docs/ARQUITETURA.md`](./docs/ARQUITETURA.md)

## O que já funciona neste protótipo
- **Início Cinematográfico (Apple TV+ / Netflix):** Destaque em tela cheia com troca automática, letreiro próprio por título, *Continuar assistindo* com barra de progresso, *Ao vivo agora*, ranking dos mais bem avaliados, *Minha lista* e trilhos de Filmes e Séries.
- **TV ao Vivo & Guia EPG:** Categorias em pílulas, filtro rápido, favoritos, grade EPG (*Agora* e *A seguir*) e **mini-player HLS real** com streams públicos abertos.
- **Player Imersivo (OSD Apple TV):** Reprodução HLS real (`hls.js`), controles translúcidos com auto-hide, **Gaveta de Zapping Rápido (`C`)**, troca de canais por setas (`↑`/`↓`), PiP e tela cheia (`F`).
- **Painel Web & Listas:** Importador real de listas **M3U/M3U8** (texto, upload `.m3u` ou URL baixada pelo servidor sem bloqueio CORS), cliente **Xtream Codes** real (`player_api.php` com canais ao vivo, filmes, séries e episódios sob demanda), ocultação/PIN de categorias e **Pareamento de TV por código de 6 dígitos**.
- **Backend Real & Persistência Local:** Banco SQLite nativo (`data/lumina.db` via `node:sqlite`), senhas Xtream criptografadas com **AES-256-GCM** e **Proxy HLS (`/api/proxy`)** com reescrita automática de manifestos `.m3u8` para contornar bloqueios CORS no navegador.
- **Simulador Modo TV (D-Pad):** Alterne em **Modo TV**, na barra superior, para ampliar a interface e o foco pensados para controle remoto.

## Imagens de demonstração
As imagens são carregadas direto da origem (ver [`src/data/artwork.ts`](./src/data/artwork.ts)): cenas de *Tears of Steel*, *Sintel* e *Big Buck Bunny* são da Blender Foundation (CC BY 3.0) e as demais do Unsplash. Antes de publicar, hospede cópias próprias. Sem imagem, a interface usa as cores do título ou canal.

## Como rodar localmente

```bash
npm install
npm run dev
```

Acesse `http://localhost:3000`.
