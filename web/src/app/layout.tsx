import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "DemoStudio AI",
  description: "Créez des vidéos de démonstration professionnelles en quelques minutes.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0f1a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
