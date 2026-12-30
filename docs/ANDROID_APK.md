# Lumina TV — Guia do APK Android (Celular + Chromecast com Google TV)

O mesmo APK gerado por este projeto funciona nativamente em:
- **Celulares e Tablets Android** (layout responsivo com barra inferior flutuante)
- **Chromecast com Google TV / Android TV / TV Box** (ícone banner 320×180 na tela inicial, `LEANBACK_LAUNCHER`, autoplay HLS, tela sempre acesa e ativação automática do **Modo TV 10-foot UI + D-Pad**)

---

## Opção 1: Compilar e baixar o APK na nuvem pelo GitHub Actions (sem instalar Android Studio)

O arquivo de workflow pronto está em [`docs/github-actions/android-apk.yml`](./github-actions/android-apk.yml).
Para ativá-lo no seu repositório `mlacerda97/iptv` (escolha uma das duas formas):
- **Pelo site do GitHub (mais rápido):** clique em **Add file → Create new file**, digite `.github/workflows/android-apk.yml`, cole o conteúdo de `docs/github-actions/android-apk.yml` e faça commit.
- **Pelo terminal:** rode `gh auth refresh -s workflow`, mova o arquivo para `.github/workflows/android-apk.yml` e faça `git push`.

Assim que o workflow estiver ativo:
1. Acesse a aba **Actions** do repositório `mlacerda97/iptv`.
2. Abra a execução mais recente de **Build Lumina TV Android APK** (ou clique em **Run workflow**).
3. Baixe o artefato **`lumina-tv-android-apk`** (contém o arquivo `app-debug.apk`).

> **Dica:** Ao disparar manualmente (*Run workflow*), você pode opcionalmente informar uma `server_url` fixa (ex: quando hospedar o Lumina TV na nuvem). Se deixar em branco, o APK abre com a tela de conexão onde você digita ou troca a URL do servidor direto pelo celular ou controle remoto da TV!

---

## Opção 2: Compilar localmente no Android Studio

Caso queira compilar o `.apk` diretamente no seu computador:
1. Instale o **Android Studio** (inclui JDK 21 e Android SDK).
2. No diretório do projeto, sincronize e abra no Android Studio:
   ```powershell
   npm.cmd run cap:sync
   npm.cmd run cap:open:android
   ```
3. No Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. O arquivo será gerado em `android/app/build/outputs/apk/debug/app-debug.apk`.

---

## Como instalar no Celular Android
1. Transfira o `app-debug.apk` para o celular (ou baixe direto pelo GitHub Actions).
2. Toque no arquivo e autorize **Instalar apps desconhecidos**.
3. Ao abrir o **Lumina TV**, informe o endereço do servidor (ex: `http://192.168.0.10:3000` na rede local com a porta `3000` liberada no Firewall do Windows, ou sua URL em nuvem).

## Como instalar no Chromecast com Google TV (Android TV)
1. No Chromecast, vá em **Configurações → Sistema → Sobre** e clique 7 vezes em **Versão do SO Android TV** para ativar **Opções do desenvolvedor** (habilite **Depuração USB / Depuração sem fio** ou permita fontes desconhecidas para o app *Send Files to TV* / *Downloader*).
2. **Jeito mais simples:** use o app gratuito **Send Files to TV** (instalado no celular e no Chromecast) para enviar o `app-debug.apk` para o Chromecast e instalar clicando nele.
3. **Via ADB (pelo PC):**
   ```powershell
   adb connect IP_DO_CHROMECAST:5555
   adb install -r android/app/build/outputs/apk/debug/app-debug.apk
   ```
4. O **Lumina TV** aparecerá direto na lista de apps do Google TV com o banner nativo e abrirá automaticamente no **Modo TV** pronto para controle remoto!
