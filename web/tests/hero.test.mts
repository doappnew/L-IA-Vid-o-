import { readFileSync, statSync, existsSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_SLIDES, buildSlides, nextIndex, AUTOPLAY_MS, HERO_SIZE } from "../src/lib/hero";
import { STUDIOS } from "../src/lib/studios";
import { HeroCarousel } from "../src/components/HeroCarousel";
const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };
const file = (p: string) => new URL(`../${p}`, import.meta.url);

// Contenu
ok("7 diapositives par défaut : présentation + une par studio", DEFAULT_SLIDES.length === 7 && DEFAULT_SLIDES[0].id === "intro" && STUDIOS.every((s) => DEFAULT_SLIDES.some((d) => d.id === s.id)));
ok("titres en français", DEFAULT_SLIDES.map((s) => s.title).join("|") === "DoneStudio-AI|Démonstration d'application|Publicité produit|Publicité application|Anniversaire|Clip musical|Vidéo créateur");
ok("chaque diapositive : titre court, phrase, bouton", DEFAULT_SLIDES.every((s) => s.title.length <= 30 && s.text.length > 20 && s.text.length <= 110 && s.cta.label && s.cta.href));
const demo = DEFAULT_SLIDES.find((s) => s.id === "demo")!;
ok("démo : « Créer une démo » vers la création", demo.cta.label === "Créer une démo" && demo.cta.href === "/projects/new?studio=demo" && demo.cta.available);
ok("studios indisponibles : « Bientôt » vers leur carte", DEFAULT_SLIDES.filter((s) => s.id !== "demo" && s.id !== "intro").every((s) => s.cta.label === "Bientôt" && !s.cta.available && s.cta.href === `/studios#${s.id}`));

// Données utilisateur
ok("sans vidéo : diapositives par défaut", buildSlides([]) === DEFAULT_SLIDES && buildSlides([{ id: "x", url: null, name: "a" }]) === DEFAULT_SLIDES);
const withV = buildSlides([{ id: "a", url: "https://x/a.mp4", name: "A" }, { id: "b", url: "https://x/b.mp4", name: "B" }, { id: "c", url: "https://x/c.mp4", name: "C" }, { id: "d", url: "https://x/d.mp4", name: "D" }]);
ok("avec vidéos : « Vos dernières vidéos » en premier (3 miniatures max)", withV[0].title === "Vos dernières vidéos" && withV[0].videos?.length === 3 && withV[0].cta.href === "/videos" && withV.length === 8);

// Comportement
ok("défilement toutes les 4 s", AUTOPLAY_MS === 4000);
ok("boucle : retour au début", nextIndex(0, 6) === 1 && nextIndex(5, 6) === 0 && nextIndex(0, 0) === 0);
const src = readFileSync(file("src/components/HeroCarousel.tsx"), "utf8");
ok("respecte prefers-reduced-motion (pas d'autoplay)", /prefers-reduced-motion: reduce\)"\);\s*if \(reduce\.matches/.test(src));
ok("pause au toucher", /onTouchStart=\{hold\}/.test(src) && /onPointerDown=\{hold\}/.test(src) && /paused\.current \|\|/.test(src));
const html = renderToStaticMarkup(createElement(HeroCarousel, { slides: DEFAULT_SLIDES }));
const imgs = html.match(/<img[^>]*>/g) ?? [];
ok("première image chargée tout de suite, les autres en différé", imgs.length === 7 && /loading="eager"/.test(imgs[0]) && imgs.slice(1).every((i) => /loading="lazy"/.test(i)));
ok("points indicateurs (un par diapositive)", (html.match(/class="hero-dot"/g) ?? []).length === 7);
ok("glissement au doigt (scroll-snap)", /\.hero-track\{[^}]*scroll-snap-type:x mandatory/.test(readFileSync(file("src/app/globals.css"), "utf8")));
const htmlV = renderToStaticMarkup(createElement(HeroCarousel, { slides: withV }));
ok("avec vidéos : la première image reste chargée tout de suite", (htmlV.match(/loading="eager"/g) ?? []).length === 1);
ok("diapositive vidéos : miniatures sans image de fond", (htmlV.match(/<video/g) ?? []).length === 3 && (htmlV.match(/<img/g) ?? []).length === 7);

// Images
const webp = (p: string) => { const b = readFileSync(file(`public${p}`)); return b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" ? b : null; };
const dims = (b: Buffer) => { const t = b.toString("ascii", 12, 16); if (t === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; if (t === "VP8L") { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; } return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]; };
for (const s of DEFAULT_SLIDES) {
  const b = existsSync(file(`public${s.image}`)) ? webp(s.image!) : null;
  ok(`image ${s.image} : WebP 1200×675, < 150 Ko`, !!b && dims(b).join() === `${HERO_SIZE.width},${HERO_SIZE.height}` && statSync(file(`public${s.image}`)).size < HERO_SIZE.maxBytes);
}
const css = readFileSync(file("src/app/globals.css"), "utf8");
ok("dégradé de secours sous chaque image", /\.hero-slide\{[^}]*background:radial-gradient[^}]*linear-gradient/.test(css) && /onError=/.test(src));
ok("hauteur ~200 px sur mobile, coins arrondis, ombre", /\.hero-slide\{[^}]*height:200px/.test(css) && /\.hero-track\{[^}]*border-radius:22px[^}]*box-shadow/.test(css));
ok("barre du bas : fond opaque", /\.tabs\{background:#ffffff/.test(css));
ok("bannières (titre incrusté) : texte gardé pour les lecteurs d'écran", (html.match(/hero-slide[^"]* banner/g) ?? []).length === 3 && /\.banner \.hero-text h2,\.banner \.hero-text p\{[^}]*clip/.test(css));
ok("images interdites exclues (logos de marques)", DEFAULT_SLIDES.every((s) => !/datavideo|tiktok|youtube|facebook/i.test(s.image ?? "")));
