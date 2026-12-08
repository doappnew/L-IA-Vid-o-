import "./globals.css";
import type { Metadata, Viewport } from "next";
import { PWA } from "@/lib/pwa";
import { SwRegister } from "@/components/shell/SwRegister";

export const metadata: Metadata = {
  title: "DoneStudio-AI",
  description: PWA.description,
  applicationName: PWA.name,
  appleWebApp: { capable: true, title: PWA.shortName, statusBarStyle: "default" },
  icons: { icon: [{ url: "/icon-192.png", sizes: "192x192" }], apple: "/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#ffffff" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        {/* Écran de démarrage : visible seulement dans l'application installée, disparaît seul (CSS). */}
        <div id="splash" aria-hidden="true"><img src="/icon-512.png" alt="" width={132} height={132} /><span>Done<b>Studio</b></span></div>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
