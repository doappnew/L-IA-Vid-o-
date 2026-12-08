import { readFileSync, statSync, existsSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_CARDS, cardsFor, buildCards, nextIndex, prevIndex, AUTOPLAY_MS, HERO_MEDIA } from "../src/lib/hero";
import { STUDIOS, openTo } from "../src/lib/studios";
import { HeroCarousel } from "../src/components/HeroCarousel";
const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };
const file = (p: string) => new URL(`../${p}`, import.meta.url);
const css = readFileSync(file("src/app/globals.css"), "utf8");
const src = readFileSync(file("src/components/HeroCarousel.tsx"), "utf8");
const dash = readFileSync(file("src/app/(app)/dashboard/page.tsx"), "utf8");
const rule = (sel: string) => (css.match(new RegExp(`(^|\\})${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`, "m")) ?? [])[2] ?? "";

// Contenu : une carte par studio, dans l'ordre de studios.ts
ok("une carte par studio (ordre de studios.ts)", DEFAULT_CARDS.map((c) => c.id).join() === STUDIOS.map((s) => s.id).join());
ok("chaque carte : titre, phrase, 3 boutons", DEFAULT_CARDS.every((c) => c.title.length <= 30 && c.text.length > 20 && c.text.length <= 110 && c.secondary.length === 2));
ok("boutons secondaires : « En savoir plus » et « Mes projets »", DEFAULT_CARDS.every((c) => c.secondary[0].label === "En savoir plus" && c.secondary[0].href === `/studios#${c.id}` && c.secondary[1].label === "Mes projets" && c.secondary[1].href === "#projets"));
const demo = DEFAULT_CARDS.find((c) => c.id === "demo")!;
ok("studio ouvert : « Démarrer » vers la création", demo.primary.label === "Démarrer" && demo.primary.href === "/projects/new?studio=demo" && demo.primary.available);
ok("non-admin : studios réservés en « Bientôt »", DEFAULT_CARDS.filter((c) => c.id !== "demo").every((c) => c.primary.label === "Bientôt" && !c.primary.available && c.primary.href === `/studios#${c.id}`));
const admin = cardsFor(true);
ok("admin : « Démarrer » partout où le studio lui est ouvert", admin.every((c) => c.primary.available === openTo(STUDIOS.find((s) => s.id === c.id)!, true) && (c.primary.available ? c.primary.label === "Démarrer" : c.primary.label === "Bientôt")));

// Vidéos de l'utilisateur
ok("sans vidéo : cartes par défaut", buildCards([]) === DEFAULT_CARDS && buildCards([{ id: "x", url: null, name: "a" }]) === DEFAULT_CARDS);
const withV = buildCards([{ id: "a", url: "https://x/a.mp4", name: "A" }, { id: "b", url: "https://x/b.mp4", name: "B" }]);
ok("avec vidéos : « Vos dernières vidéos » en premier, fond = la dernière vidéo", withV[0].id === "videos" && withV[0].video === "https://x/a.mp4" && withV[0].primary.href === "/videos" && withV.length === STUDIOS.length + 1);

// Comportement
ok("défilement automatique toutes les 6 s", AUTOPLAY_MS === 6000);
ok("boucle dans les deux sens", nextIndex(5, 6) === 0 && prevIndex(0, 6) === 5 && nextIndex(0, 0) === 0 && prevIndex(0, 0) === 0);
ok("prefers-reduced-motion : pas d'autoplay ni de vidéo", /prefers-reduced-motion: reduce\)"\)/.test(src) && /if \(reduce\.matches \|\| cards\.length < 2\) return/.test(src) && /c\.video && motion &&/.test(src));
ok("pause au toucher", /onTouchStart=\{hold\}/.test(src) && /onPointerDown=\{hold\}/.test(src) && /paused\.current \|\|/.test(src));
ok("seule la vidéo visible joue, les autres en pause", /i === index && motion\) v\.play\(\)/.test(src) && /else v\.pause\(\)/.test(src));
ok("vidéo muette, en boucle, lecture en ligne", (() => { const v = src.slice(src.indexOf("<video"), src.indexOf("/>", src.indexOf("<video"))); return ["muted", "autoPlay=", "playsInline", "loop"].every((a) => v.includes(a)); })());
ok("vidéos chargées seulement une fois la carte atteinte", /seen\.has\(i\)/.test(src) && /preload=\{i === index \? "auto" : "none"\}/.test(src));

// Rendu
const html = renderToStaticMarkup(createElement(HeroCarousel, { cards: DEFAULT_CARDS }));
const imgs = html.match(/<img[^>]*>/g) ?? [];
ok("image de repli : la première tout de suite, les autres en différé", imgs.length === STUDIOS.length && /loading="eager"/.test(imgs[0]) && imgs.slice(1).every((i) => /loading="lazy"/.test(i)));
ok("aucune vidéo avant l'affichage dans le navigateur", !/<video/.test(html));
ok("titres et textes affichés", DEFAULT_CARDS.every((c) => html.includes(`<h2>${c.title.replace("'", "&#x27;")}</h2>`)));
ok("bouton blanc « Démarrer » et « Bientôt » grisé", (html.match(/class="wc-btn solid"/g) ?? []).length === 1 && (html.match(/class="wc-btn soon"/g) ?? []).length === STUDIOS.length - 1);
ok("deux boutons translucides par carte", (html.match(/class="wc-btn ghost"/g) ?? []).length === STUDIOS.length * 2);
ok("« Explorez les studios », flèches ‹ › et points", html.includes("Explorez les studios") && /aria-label="Carte précédente"/.test(html) && /aria-label="Carte suivante"/.test(html) && (html.match(/class="wc-dot"/g) ?? []).length === STUDIOS.length);

// Mise en page
ok("cartes : 86 % de large, 70 % de haut, coins de 28 px", /flex:0 0 86%/.test(rule(".wc-card")) && /height:70svh/.test(rule(".wc-card")) && /border-radius:28px/.test(rule(".wc-card")));
ok("glissement au doigt (scroll-snap), la carte suivante dépasse", /scroll-snap-type:x mandatory/.test(rule(".wc-track")) && /scroll-snap-align:start/.test(rule(".wc-card")));
ok("dégradé sombre sous le texte", /linear-gradient/.test(rule(".wc-shade")) && /object-fit:cover/.test(rule(".wc-bg")));
ok("bouton plein blanc / contours translucides", /background:#ffffff/.test(rule(".wc-btn.solid")) && /border:1\.5px solid rgba\(255,255,255/.test(rule(".wc-btn.ghost")));
ok("cibles tactiles ≥ 44 px (flèches, points, boutons)", /width:44px;height:44px/.test(rule(".wc-arrow")) && /width:44px;height:44px/.test(rule(".wc-dot")) && /min-height:48px/.test(rule(".wc-btn")));
ok("barre du bas : fond opaque", /\.tabs\{background:#ffffff/.test(css));

// Accueil : rien n'est enlevé
ok("accueil : carrousel, « Nouveau projet », « Projets récents »", /<HeroCarousel cards=\{cards\} \/>/.test(dash) && /href="\/projects\/new"/.test(dash) && /id="projets">Projets récents/.test(dash) && dash.indexOf("<HeroCarousel") < dash.indexOf("Projets récents"));

// Médias : une vidéo < 3 Mo en 720p + une image WebP par studio
const webpDims = (b: Buffer) => { const t = b.toString("ascii", 12, 16); if (t === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; if (t === "VP8L") { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; } return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]; };
for (const c of DEFAULT_CARDS) {
  const v = file(`public${c.video}`), p = file(`public${c.poster}`);
  const mp4 = existsSync(v) ? readFileSync(v) : null;
  ok(`${c.video} : MP4 < 3 Mo`, !!mp4 && mp4.toString("ascii", 4, 8) === "ftyp" && statSync(v).size < HERO_MEDIA.maxVideoBytes);
  ok(`${c.video} : 720×1280, sans piste son`, !!mp4 && mp4.includes(Buffer.from("avc1")) && !mp4.includes(Buffer.from("soun")) && mp4.includes(Buffer.from([0x02, 0xd0, 0x00, 0x00, 0x05, 0x00])));
  const b = existsSync(p) ? readFileSync(p) : null;
  ok(`${c.poster} : WebP 720×1280 < 150 Ko`, !!b && b.toString("ascii", 8, 12) === "WEBP" && webpDims(b).join() === `${HERO_MEDIA.width},${HERO_MEDIA.height}` && statSync(p).size < HERO_MEDIA.maxPosterBytes);
}
ok("visuels originaux (aucune marque ni source externe)", DEFAULT_CARDS.every((c) => !/datavideo|tiktok|youtube|facebook|http/i.test(`${c.video}${c.poster}`)));
