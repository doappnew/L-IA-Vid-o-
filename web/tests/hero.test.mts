import { readFileSync, existsSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { DEFAULT_CARDS, SLIDES, cardsFor, nextIndex, prevIndex, swipeDir, AUTOPLAY_MS, HERO_MEDIA } from "../src/lib/hero";
import { STUDIOS, openTo } from "../src/lib/studios";
import { HeroCarousel } from "../src/components/HeroCarousel";
const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };
const file = (p: string) => new URL(`../${p}`, import.meta.url);
const css = readFileSync(file("src/app/globals.css"), "utf8");
const src = readFileSync(file("src/components/HeroCarousel.tsx"), "utf8");
const dash = readFileSync(file("src/app/(app)/dashboard/page.tsx"), "utf8");
const rule = (sel: string) => (css.match(new RegExp(`(^|\\})${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`, "m")) ?? [])[2] ?? "";

// Contenu
ok("13 images, dans l'ordre des numéros", SLIDES.length === 13 && SLIDES.every((s, i) => s.file.startsWith(String(i + 1).padStart(2, "0") + "-")));
ok("les 6 studios sont présentés", STUDIOS.every((s) => SLIDES.some((x) => x.studio === s.id)));
ok("chaque diapositive : titre et phrase courts, 3 boutons", DEFAULT_CARDS.every((c) => c.title.length <= 32 && c.text.length > 20 && c.text.length <= 90 && c.secondary.length === 2));
const by = (cards: typeof DEFAULT_CARDS, admin: boolean) => cards.every((c, i) => {
  const st = SLIDES[i].studio; if (st === "all") return c.primary.href === "/studios" && c.primary.available;
  const open = openTo(STUDIOS.find((s) => s.id === st)!, admin);
  return c.primary.available === open && c.primary.label === (open ? "Démarrer" : "Bientôt") && c.primary.href === (open ? `/projects/new?studio=${st}` : `/studios#${st}`);
});
ok("non-admin : « Démarrer » seulement pour les studios ouverts", by(DEFAULT_CARDS, false));
ok("admin : « Démarrer » partout où le studio lui est ouvert", by(cardsFor(true), true));

// Comportement
ok("défilement automatique toutes les 6 s, en boucle", AUTOPLAY_MS === 6000 && nextIndex(12, 13) === 0 && prevIndex(0, 13) === 12 && nextIndex(0, 0) === 0 && prevIndex(0, 0) === 0);
ok("balayage : gauche = suivante, droite = précédente, vertical ignoré", swipeDir(-80, 5) === 1 && swipeDir(80, 5) === -1 && swipeDir(-20, 0) === 0 && swipeDir(60, 90) === 0);
ok("aucun glissement (ni scroll-snap, ni translation)", !/scroll-snap/.test(css) && !/scrollTo/.test(src) && !/\.wc[^{]*\{[^}]*translate/.test(css));
ok("fondu entre les images", /opacity:0/.test(rule(".wc-slide")) && /transition:opacity/.test(rule(".wc-slide")) && /opacity:1/.test(rule(".wc-slide.is-on")));
ok("image entière, même au bout du zoom (jamais plus de 100 %)", /object-fit:contain/.test(rule(".wc-img")) && /@keyframes wc-zoom\{from\{transform:scale\(\.94\)\}to\{transform:scale\(1\)\}\}/.test(css));
ok("prefers-reduced-motion : pas de défilement ni de zoom", /n < 2 \|\| window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches/.test(src) && /reduce\)\{\.wc-slide[^@]*animation:none/.test(css));

// Rendu
const html = renderToStaticMarkup(createElement(HeroCarousel, { cards: DEFAULT_CARDS }));
ok("seule la première image est chargée au départ", (html.match(/class="wc-img"/g) ?? []).length === 1 && html.includes(DEFAULT_CARDS[0].image));
ok("texte et boutons hors de l'image", html.indexOf("wc-body") > html.indexOf("wc-img") && /flex:none/.test(rule(".wc-body")) && !/absolute/.test(rule(".wc-body")));
ok("flèches et compteur", /aria-label="Image précédente"/.test(html) && /aria-label="Image suivante"/.test(html) && /1<!-- --> \/ <!-- -->13|1 \/ 13/.test(html));
ok("carte : 70 % de la hauteur, coins arrondis", /height:70svh/.test(rule(".wc-stage")) && /border-radius:28px/.test(rule(".wc-stage")));
ok("cibles tactiles ≥ 44 px", /width:44px;height:44px/.test(rule(".wc-arrow")) && /min-height:48px/.test(rule(".wc-btn")));
ok("barre du bas : fond opaque", /\.tabs\{background:#ffffff/.test(css));
ok("accueil : carrousel, « Nouveau projet », « Projets récents »", /<HeroCarousel cards=\{cards\} \/>/.test(dash) && /href="\/projects\/new"/.test(dash) && /id="projets">Projets récents/.test(dash));

// Images
for (const c of DEFAULT_CARDS) {
  const p = file(`public${c.image}`), q = file(`public${c.backdrop}`);
  const b = existsSync(p) ? readFileSync(p) : null, f = existsSync(q) ? readFileSync(q) : null;
  const m = b && await sharp(b).metadata();
  ok(`${c.image} : WebP aux bonnes dimensions, poids maîtrisé`, !!b && !!f && m?.format === "webp" && m.width === c.width && m.height === c.height && b.length < HERO_MEDIA.maxImageBytes && f.length < HERO_MEDIA.maxBackdropBytes);
}
