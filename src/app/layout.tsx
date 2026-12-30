import type { Metadata, Viewport } from "next";
import { uiFont } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lumina TV",
  description: "Canais ao vivo, filmes e séries das suas listas, na TV, no celular e na web.",
};

export const viewport: Viewport = {
  themeColor: "#0a0a0b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={uiFont.variable}>
      <body className="min-h-screen bg-canvas font-sans text-ink">{children}</body>
    </html>
  );
}
