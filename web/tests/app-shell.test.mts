import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NAV, activeTab } from "../src/lib/nav";
import { projectState, renderLabel } from "../src/lib/project-state";
import { StudioGrid } from "../src/components/shell/StudioGrid";
import manifest from "../src/app/manifest";
import { config, PRIVATE } from "../src/proxy";
const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };
const root = new URL("../", import.meta.url);
const file = (p: string) => new URL(p, root);

// Navigation
ok("4 onglets : Accueil, Studios, Mes vidéos, Compte", NAV.map((n) => n.label).join() === "Accueil,Studios,Mes vidéos,Compte");
ok("onglet actif : projet → Accueil, admin → Compte", activeTab("/projects/abc") === "/dashboard" && activeTab("/admin") === "/account" && activeTab("/videos") === "/videos" && activeTab("/studios") === "/studios");

// États des projets
ok("état : brouillon", projectState("draft").label === "Brouillon");
ok("état : rendu en cours prime", projectState("storyboard_ready", { status: "running" }).key === "rendering" && projectState("draft", { status: "queued" }).key === "rendering");
ok("état : terminé", projectState("rendering", { status: "done" }).label === "Terminé");
ok("état : statut inconnu → brouillon", projectState("???").key === "draft" && projectState(null).key === "draft");
ok("rendu : libellés", renderLabel("running", 40) === "Rendu en cours · 40 %" && renderLabel("done") === "Terminé" && renderLabel("failed") === "Échec");

// Studios
const html = renderToStaticMarkup(createElement(StudioGrid));
ok("studios : 6 cartes", (html.match(/class="studio-card/g) ?? []).length === 6);
ok("studios : 1 bouton Démarrer vers la création", (html.match(/>Démarrer/g) ?? []).length === 1 && html.includes('href="/projects/new?studio=demo"'));
ok("studios : 5 cartes grisées « Bientôt » sans lien", (html.match(/class="studio-card off"/g) ?? []).length === 5 && (html.match(/>Bientôt</g) ?? []).length === 5 && (html.match(/<a /g) ?? []).length === 1);
ok("studios : une icône par carte", (html.match(/class="studio-ico"><svg/g) ?? []).length === 6);
const css = readFileSync(file("src/app/globals.css"), "utf8");
ok("studios : texte aligné à gauche, bouton collé au titre", /\.studio-card\{[^}]*text-align:left/.test(css) && /\.studio-head\{[^}]*justify-content:flex-start/.test(css));

// Ergonomie mobile
ok("zones sûres prises en compte (haut, bas, côtés)", ["safe-area-inset-top", "safe-area-inset-bottom", "safe-area-inset-left", "safe-area-inset-right"].every((s) => css.includes(s)));
const minH = [...css.matchAll(/min-height:(\d+)px/g)].map((m) => Number(m[1]));
ok("cibles tactiles ≥ 44 px (onglets, boutons, pastilles)", /\.tab\{[^}]*min-height:52px/.test(css) && /\.pill\{[^}]*min-height:44px/.test(css) && /\.btn\{[^}]*min-height:48px/.test(css) && minH.every((h) => h >= 44));
ok("menu latéral sur ordinateur", /@media \(min-width:900px\)\{[\s\S]*\.side\{display:flex/.test(css));

// PWA : manifeste
const m = (((manifest as unknown as { default?: typeof manifest }).default) ?? manifest)();
ok("manifeste : noms", m.name === "DoneStudio-AI" && m.short_name === "DoneStudio");
ok("manifeste : standalone, start_url /dashboard", m.display === "standalone" && m.start_url === "/dashboard");
ok("manifeste : couleurs du logo", m.theme_color === "#2938e3" && m.background_color === "#01031a");
ok("manifeste : icônes 192, 512 et maskable", JSON.stringify(m.icons?.map((i) => [i.src, i.sizes, i.purpose])) === JSON.stringify([["/icon-192.png", "192x192", "any"], ["/icon-512.png", "512x512", "any"], ["/icon-maskable-512.png", "512x512", "maskable"]]));
const png = (p: string) => { const b = readFileSync(file(`public/${p}`)); return b.readUInt32BE(0) === 0x89504e47 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : [0, 0]; };
ok("icônes présentes aux bonnes tailles", png("icon-192.png").join() === "192,192" && png("icon-512.png").join() === "512,512" && png("icon-maskable-512.png").join() === "512,512" && png("apple-touch-icon.png").join() === "180,180" && existsSync(file("public/logo-complet.png")));

// PWA : service worker
const sw = readFileSync(file("public/sw.js"), "utf8");
const ctx: Record<string, unknown> = { self: { location: { origin: "https://app.test" }, addEventListener() {} }, URL };
vm.createContext(ctx); vm.runInContext(sw, ctx);
const strategy = ctx.strategy as (u: URL, m: string, r: boolean, mode: string) => string;
const S = (path: string, o: { method?: string; range?: boolean; mode?: string; origin?: string } = {}) =>
  strategy(new URL(path, o.origin ?? "https://app.test"), o.method ?? "GET", o.range ?? false, o.mode ?? "no-cors");
ok("sw : /api jamais en cache", S("/api/projects/1/render") === "network" && S("/api/health") === "network" && S("/api/x", { mode: "navigate" }) === "network");
ok("sw : vidéos et audio jamais en cache", S("/a/b.mp4") === "network" && S("/x.wav") === "network" && S("/_next/static/v.mp4") === "network" && S("/x", { range: true }) === "network");
ok("sw : autres domaines (Supabase, liens signés) jamais en cache", S("/storage/v1/object/sign/media/a.mp4", { origin: "https://xyz.supabase.co" }) === "network" && S("/_next/static/a.js", { origin: "https://cdn.test" }) === "network");
ok("sw : pages privées jamais en cache (réseau + page Hors ligne)", ["/dashboard", "/projects/1", "/admin", "/videos", "/account", "/studios"].every((p) => S(p, { mode: "navigate" }) === "page") && S("/dashboard?_rsc=1") === "network" && S("/dashboard") === "network");
ok("sw : l'enveloppe est en cache", S("/_next/static/chunks/a.js") === "cache" && S("/offline.html") === "cache" && S("/icon-192.png") === "cache");
ok("sw : requêtes non GET ignorées", S("/_next/static/a.js", { method: "POST" }) === "network");
ok("sw : page Hors ligne précachée", /const OFFLINE = "\/offline.html"/.test(sw) && readFileSync(file("public/offline.html"), "utf8").includes("Hors ligne"));

// Proxy : fichiers PWA publics, pages privées protégées
const re = new RegExp(`^${config.matcher[0]}$`);
ok("proxy : sw.js, manifeste, icônes, hors ligne et santé hors authentification", ["/sw.js", "/manifest.webmanifest", "/icon-192.png", "/offline.html", "/api/health"].every((p) => !re.test(p)));
ok("proxy : pages et API protégées", ["/dashboard", "/videos", "/account", "/studios", "/projects/1", "/api/projects/1/render"].every((p) => re.test(p)));
{
  const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
  ok("rapidité : page d'attente immédiate pour toutes les pages privées", ["", "dashboard/", "videos/", "studios/", "projects/[id]/"].every((d) => /Skeleton/.test(src(`app/(app)/${d}loading.tsx`))));
  ok("sécurité : la mise en page privée vérifie vraiment la connexion", /currentUser\(\)/.test(src("app/(app)/layout.tsx")) && /if \(!user\) redirect\("\/login"\)/.test(src("app/(app)/layout.tsx")) && /auth\.getUser\(\)/.test(src("lib/session.ts")));
  ok("déconnexion : pages privées retirées de la mémoire", /location\.replace\("\/login"\)/.test(src("components/shell/SignOut.tsx")));
  ok("proxy : décors, modèles et musiques servis sans vérification de session", ["/decors/neon.jpg", "/cadrage/image.onnx", "/selfie/selfie_segmentation.js", "/music/elan.mp3"].every((p) => !re.test(p)));
}
ok("proxy : nouvelles pages privées", ["/studios", "/videos", "/account"].every((p) => PRIVATE.includes(p)));

// Pages existantes intégrées dans la coque, pas de page vitrine
const app = (p: string) => existsSync(file(`src/app/(app)/${p}`));
ok("pages existantes dans la coque", app("projects/[id]/page.tsx") && app("projects/new/page.tsx") && app("admin/page.tsx") && app("dashboard/page.tsx") && app("layout.tsx"));
ok("pas de page vitrine : / redirige vers l'application", readFileSync(file("src/app/page.tsx"), "utf8").includes('redirect("/dashboard")'));
