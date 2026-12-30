package com.luminatv.app;

import android.app.UiModeManager;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Mantém a tela ligada durante reprodução de TV ao vivo, filmes e séries
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            WebSettings settings = webView.getSettings();

            // Permite autoplay de streams HLS e prévia ao vivo sem gesto extra na TV
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setDomStorageEnabled(true);

            // Sinaliza ao frontend React quando o APK está rodando em Android TV / Chromecast
            UiModeManager uiModeManager = (UiModeManager) getSystemService(UI_MODE_SERVICE);
            if (uiModeManager != null
                    && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION) {
                String currentUa = settings.getUserAgentString();
                if (currentUa != null && !currentUa.contains("LuminaTV-AndroidTV")) {
                    settings.setUserAgentString(currentUa + " LuminaTV-AndroidTV");
                }
            }
        }
    }
}
