/** Onglets de la coque d'application (barre du bas sur mobile, menu latéral sur ordinateur). */
export const NAV = [
  { href: "/dashboard", label: "Accueil", icon: "home" },
  { href: "/studios", label: "Studios", icon: "grid" },
  { href: "/videos", label: "Mes vidéos", icon: "play" },
  { href: "/account", label: "Compte", icon: "user" },
] as const;
export type NavIcon = (typeof NAV)[number]["icon"];

/** Onglet actif : les pages de projet appartiennent à l'Accueil, /admin et /abonnement au Compte. */
export function activeTab(path: string): string | null {
  if (path.startsWith("/projects") || path === "/dashboard") return "/dashboard";
  if (path.startsWith("/admin") || path.startsWith("/abonnement")) return "/account";
  return NAV.find((n) => path === n.href || path.startsWith(n.href + "/"))?.href ?? null;
}
