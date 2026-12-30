# Lumina TV — Arquitetura, Planejamento & Especificação UI/UX

> **Conceito:** Player de IPTV & Streaming multiplataforma (Web, Android Mobile e Android TV / Chromecast com Google TV) com foco obsessivo em **UI/UX cinematográfica (estilo Apple TV+ e Netflix)** e **Painel Web em nuvem** para gerenciamento de listas (M3U / M3U8 / Xtream Codes), perfis e dispositivos — sem digitar URLs no controle remoto.

---

## 1. Visão de Produto & Diferencial de UX

Apps tradicionais de IPTV (como Black P2P, UniTV e players genéricos) costumam sofrer com:
- Menus poluídos, fontes despadronizadas e sensação de aplicativo antigo/amador.
- Navegação ruim no controle remoto (foco perdido, muitos cliques para trocar de canal).
- Configuração trabalhosa direto na TV.
- Falta de continuidade entre celular, navegador e TV.

### Proposta do Lumina TV
| Pilar | Solução |
| :--- | :--- |
| **Visual Cinematográfico** | Dark mode profundo (`#07080D`), superfícies translúcidas (*glassmorphism* estilo tvOS/Apple TV), foco luminoso com escala suave nos cards e pôsteres em destaque estilo Netflix. |
| **Modelo BYO (Traga sua Lista)** | O app não hospeda nem embute canais de terceiros. O usuário importa listas **M3U/M3U8** ou credenciais **Xtream Codes** no Painel Web (ou usa streams abertos/próprios). Legal, escalável e publicável. |
| **Pareamento Estilo YouTube/Netflix** | A TV exibe um **código de 6 dígitos** (ou QR Code). O usuário aprova no celular/PC e todas as listas, categorias ocultas, favoritos e histórico sincronizam na hora. |
| **Experiência Dual (Toque + D-Pad)** | A mesma base se adapta para **Mobile/Desktop** (toque/mouse) e **Modo TV 10-foot UI** (navegação 100% por setas, OK e Voltar do controle remoto do Chromecast/Android TV). |
| **Zapping Instantâneo** | Troca rápida de canal via gaveta lateral translúcida ou setas `↑/↓` direto sobre o vídeo em reprodução, sem voltar para telas intermediárias. |

---

## 2. Arquitetura do Sistema

```mermaid
flowchart TD
    subgraph Clientes ["Camada de Clientes"]
        WEB["Web App & Painel Admin\n(Next.js + React + Tailwind)"]
        MOB["APK Android Mobile\n(Capacitor + Next.js + ExoPlayer)"]
        TV["APK Android TV / Chromecast Google TV\n(Capacitor + Leanback + D-Pad + ExoPlayer)"]
    end

    subgraph Backend ["Camada de Aplicação / API (Next.js Route Handlers ou Fastify)"]
        AUTH["Auth & Pareamento de TV\n(JWT + Código 6 dígitos)"]
        SYNC["Parser & Sync Engine\n(M3U/M3U8 + Xtream Codes + XMLTV EPG)"]
        PROXY["HLS / Media Proxy\n(CORS Web + Headers Customizados)"]
        API["REST / tRPC API\n(Perfis, Listas, Histórico, Favoritos)"]
    end

    subgraph Infra ["Dados & Cache"]
        DB[("PostgreSQL\n(Usuários, Perfis, Listas, Histórico)")]
        REDIS[("Redis / Cache\n(EPG, Catálogo Parseado, Códigos TV)")]
        LOCAL[("IndexedDB / SQLite Local\n(Cache de Lista Gigante no Device)")]
    end

    WEB --> API
    WEB --> PROXY
    MOB --> API
    TV --> API
    TV --> LOCAL
    MOB --> LOCAL

    API --> AUTH
    API --> SYNC
    AUTH --> DB
    AUTH --> REDIS
    API --> DB
    SYNC --> REDIS
    SYNC --> DB
```

### Decisão Técnica Crítica: Performance com Listas Gigantes (50.000+ itens)
Listas IPTV reais frequentemente têm entre **15.000 e 100.000 entradas** (canais + filmes + séries).
- **Na Web / Painel:** O backend faz o parse em *streaming*, agrupa por categorias e entrega resultados paginados/indexados (ou comprimidos com gzip/JSON enxuto).
- **No App Android / TV:** Cache local (IndexedDB / SQLite) para abertura instantânea em menos de 1 segundo, com atualização silenciosa em segundo plano (*stale-while-revalidate*).
- **Proxy HLS na Web:** Muitos servidores de stream não enviam cabeçalhos CORS (`Access-Control-Allow-Origin`). No navegador, o player usa um endpoint proxy leve (`/api/stream-proxy`); no APK Android, o **ExoPlayer nativo** acessa o stream diretamente sem restrição de CORS e com decodificação de hardware (H.264, HEVC/H.265, MPEG-TS, HLS).

---

## 3. Modelagem de Banco de Dados (PostgreSQL)

```mermaid
erDiagram
    USERS ||--o{ PROFILES : possui
    USERS ||--o{ PLAYLISTS : importa
    USERS ||--o{ DEVICES : vincula
    PLAYLISTS ||--o{ PLAYLIST_CATEGORIES : organiza
    PROFILES ||--o{ FAVORITES : salva
    PROFILES ||--o{ WATCH_HISTORY : registra

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string name
        timestamp created_at
    }

    PROFILES {
        uuid id PK
        uuid user_id FK
        string name
        string avatar_url
        boolean is_kids
        string pin_hash
        jsonb preferences
    }

    DEVICES {
        uuid id PK
        uuid user_id FK
        string name
        string platform "web | android_mobile | android_tv"
        string pairing_code "6 digitos"
        timestamp pairing_expires_at
        timestamp paired_at
        timestamp last_seen_at
    }

    PLAYLISTS {
        uuid id PK
        uuid user_id FK
        string name
        string type "m3u_url | m3u_file | xtream"
        text source_url
        string xtream_host
        string xtream_user
        text xtream_pass_enc
        text epg_url
        int auto_refresh_hours
        timestamp last_synced_at
        string status "active | error | syncing"
    }

    PLAYLIST_CATEGORIES {
        uuid id PK
        uuid playlist_id FK
        string name
        string media_type "live | movie | series"
        int sort_order
        boolean is_hidden
        boolean is_adult
    }

    FAVORITES {
        uuid id PK
        uuid profile_id FK
        uuid playlist_id FK
        string media_key "hash estavel (tvg_id ou url)"
        string media_type "live | movie | series"
        string title
        text logo_url
        timestamp created_at
    }

    WATCH_HISTORY {
        uuid id PK
        uuid profile_id FK
        string media_key
        string media_type "movie | series"
        string title
        text poster_url
        int season_number
        int episode_number
        int position_seconds
        int duration_seconds
        timestamp updated_at
    }
```

### Tabelas Complementares (EPG / Cache)
- **`epg_programs`**: `(id, epg_source_id, channel_tvg_id, title, description, start_at, end_at, category)` — populada por um cron/worker que baixa arquivos XMLTV (`.xml` / `.xml.gz`) e mantém apenas uma janela de `-24h` a `+72h` para manter o banco leve e rápido.

---

## 4. Fluxos Principais

### 4.1 Fluxo de Pareamento da TV (Zero Digitação no Controle)
```mermaid
sequenceDiagram
    participant TV as App Android TV / Chromecast
    participant API as Lumina API + Redis
    participant WEB as Celular / Painel Web

    TV->>API: POST /api/devices/pair/init
    API-->>TV: { code: "849-210", device_token_temp, expires_in: 300s }
    Note over TV: Exibe tela minimalista com código grande + QR Code
    loop Polling (ou WebSocket/SSE)
        TV->>API: GET /api/devices/pair/status?code=849-210
    end
    WEB->>API: POST /api/devices/pair/confirm { code: "849-210", user_jwt }
    API-->>WEB: 200 OK (TV vinculada!)
    API-->>TV: { status: "paired", access_token, playlists_sync_url }
    Note over TV: Abre direto na seleção de perfil / Home com tudo sincronizado
```

### 4.2 Fluxo de Importação e Organização de Lista
1. Usuário acessa o **Painel Web** (no PC ou celular).
2. Clica em **Adicionar Lista** → escolhe **URL M3U/M3U8**, **Upload de arquivo `.m3u`** ou **Login Xtream Codes** (`host`, `usuário`, `senha`).
3. O sistema valida, conta canais/filmes/séries e lista todas as categorias encontradas.
4. O usuário desativa categorias que não quer ver na TV (ex: canais de outros países), ativa bloqueio por PIN em categorias sensíveis e associa uma URL de **EPG (XMLTV)**.
5. Todos os dispositivos vinculados recebem a lista já limpa e organizada.

---

## 5. Mapa de Telas (Design System Apple TV+ / Netflix)

### 5.1 Princípios Visuais
- **Paleta:** Fundo cinematográfico `#07080D`, elevação `#11131C`, bordas sutis `rgba(255,255,255,0.08)`, glassmorphism `backdrop-blur-xl bg-white/[0.06]`, acento principal **Indigo/Azul Apple (`#3B82F6` / `#6366F1`)** + badge **AO VIVO (`#E50914` Netflix Red)**.
- **Tipografia:** Sans-serif geométrica limpa (`Inter` / `Plus Jakarta Sans`), números tabulares para horários de EPG e contagem de tempo.
- **Feedback de Foco (Essencial para TV):** Todo elemento focável tem anel luminoso branco/azul suave + elevação `scale(1.04)` + sombra profunda — impossível perder onde o cursor do controle remoto está.

### 5.2 Inventário de Telas
1. **Navegação Principal (Dock Lateral Retrátil na TV/Desktop + Bottom Bar no Mobile):**
   - `Início` | `TV ao Vivo` | `Filmes` | `Séries` | `Busca` | `Painel & Listas` | `Seletor de Perfil / Modo TV`
2. **Tela Início (Home):**
   - **Hero Billboard** em tela cheia (estilo Apple TV+) com gradiente cinematográfico, badge de qualidade (`4K HDR`, `Dolby Atmos`, `AO VIVO`), sinopse curta e botões **Assistir Agora** e **Detalhes / + Minha Lista**.
   - **Continuar Assistindo** com barra de progresso vermelha/azul fina na base do card.
   - **Ao Vivo Agora** (cards 16:9 com preview do canal, logo, programa atual e barra de progresso do EPG).
   - **Filmes & Séries em Destaque** (pôsteres verticais 2:3 estilo Netflix com expansão no hover/foco).
3. **Tela TV ao Vivo + Guia EPG:**
   - Coluna esquerda: Categorias filtráveis (`Favoritos`, `Todos`, `Esportes`, `Filmes`, `Notícias`, `Documentários`, `Infantil`).
   - Centro/Esquerda: Lista elegante de canais com logo, número, programa atual, próximo programa e progresso em tempo real.
   - Direita: **Preview ao vivo (Mini-player)** com informações detalhadas do EPG e botão para expandir em **Tela Cheia**.
4. **Tela Catálogo VOD (Filmes & Séries):**
   - Filtros horizontais em pílula estilo Apple TV, grade responsiva de pôsteres e **Modal de Detalhes Cinematográfico** (sinopse, ano, classificação, duração, seletor de temporadas/episódios e botão Assistir).
5. **Player Imersivo (Full-screen OSD):**
   - Reprodução real de streams **HLS (`.m3u8`)** via `hls.js` + suporte a streams de teste públicos.
   - HUD translúcido estilo Apple TV que some após 3 segundos sem interação.
   - **Gaveta de Zapping Rápido** (lista de canais sobreposta à esquerda sem parar o vídeo).
   - Controles: Play/Pause, Canal Anterior/Próximo (`↑`/`↓`), Volume, Mudo, Qualidade, Legendas/Áudio, PiP e Tela Cheia.
6. **Painel de Gerenciamento (Portal Web):**
   - **Minhas Listas:** Importar lista M3U por URL, colar texto M3U real (parseado no momento!), carregar arquivo `.m3u` ou cadastrar credenciais Xtream Codes.
   - **Curadoria de Categorias:** Liga/desliga de categorias visíveis na TV e proteção por PIN.
   - **Dispositivos & Pareamento TV:** Gerador/simulador de código de 6 dígitos para conectar Chromecast / Android TV + lista de dispositivos conectados com opção de revogar acesso.

---

## 6. Estratégia Android Mobile & Android TV (Capacitor)

Para transformar o projeto Next.js em **APK Android** (compatível com celulares e Chromecast com Google TV):

1. **Empacotamento com Capacitor:**
   - Configurar `next.config` com build estático (`output: 'export'`) ou apontando o WebView do Capacitor para a URL do app (com cache offline) dependendo de usar API externa ou integrada.
   - Adicionar plataforma Android: `npx cap add android`.
2. **Adaptação Android TV / Chromecast (`AndroidManifest.xml`):**
   - Declarar `<uses-feature android:name="android.software.leanback" android:required="false" />` e `<uses-feature android:name="android.hardware.touchscreen" android:required="false" />` para o **mesmo APK** instalar tanto em celular quanto em Android TV.
   - Adicionar `LEANBACK_LAUNCHER` na Activity principal e o banner de TV (`320x180dp`).
3. **Controle Remoto (D-Pad):**
   - Mapear eventos de teclado (`ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `Enter`, `Escape`/`Backspace`, `ChannelUp`, `ChannelDown`).
   - Garantir gerenciamento de foco previsível (spatial navigation) em todas as listas, modais e controles do player.
4. **Engine de Vídeo Nativa (Fase APK):**
   - Na Web: `hls.js` / `<video>`.
   - No APK Android/TV: Integrar **Media3 / ExoPlayer** via plugin Capacitor nativo (renderizado atrás do WebView transparente para manter a mesma UI React do OSD Apple TV, com performance nativa de decodificação em hardware para 4K/HEVC/TS!).

---

## 7. Roadmap de Desenvolvimento

- **Fase 1 (Atual — Esboço Visual + Arquitetura):**
  - Documentação completa de arquitetura, banco e fluxos (`docs/ARQUITETURA.md`).
  - Protótipo funcional em Next.js com UI/UX estilo Apple TV+ / Netflix, Player HLS real com streams de teste públicos abertos, TV ao Vivo + EPG, Filmes/Séries, Busca, Painel de importação M3U real (client-side parser!), Pareamento de TV e **Simulador de Modo TV (navegação por teclado/D-Pad)**.
- **Fase 2 (Backend & Persistência):**
  - Banco PostgreSQL + Prisma/Drizzle, autenticação real, API de listas M3U/Xtream criptografadas, Proxy HLS para Web e sincronização de histórico/favoritos.
- **Fase 3 (EPG Real & Performance em Escala):**
  - Worker XMLTV para guia de programação real + cache Redis + virtualização de listas gigantes (`@tanstack/react-virtual`).
- **Fase 4 (Empacotamento APK Android & Android TV):**
  - Setup Capacitor Android, manifest Leanback (TV + Mobile no mesmo APK), testes no Chromecast com Google TV e ponte nativa ExoPlayer/Media3.
