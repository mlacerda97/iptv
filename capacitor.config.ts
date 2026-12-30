import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.LUMINA_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: "com.luminatv.app",
  appName: "Lumina TV",
  webDir: "android-shell",
  backgroundColor: "#0a0a0b",
  server: serverUrl
    ? {
        url: serverUrl,
        cleartext: true,
        allowNavigation: ["*"],
      }
    : {
        cleartext: true,
        allowNavigation: ["*"],
      },
  android: {
    allowMixedContent: true,
    backgroundColor: "#0a0a0b",
    webContentsDebuggingEnabled: true,
  },
};

export default config;
