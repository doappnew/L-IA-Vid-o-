import type { MetadataRoute } from "next";
import { PWA } from "@/lib/pwa";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: PWA.name, short_name: PWA.shortName, description: PWA.description,
    id: "/dashboard", start_url: "/dashboard", scope: "/", display: "standalone", orientation: "portrait",
    lang: "fr", dir: "ltr", background_color: PWA.background, theme_color: PWA.theme,
    categories: ["productivity", "photo", "video"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
