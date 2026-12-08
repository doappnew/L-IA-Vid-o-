// Illustrations provisoires originales du carrousel d'accueil (formes vectorielles aux couleurs du logo).
// Usage : node scripts/hero-illustrations.mjs  → public/hero/*.webp (1200×675, < 150 Ko)
import sharp from "sharp";
import { mkdirSync, statSync } from "node:fs";

const W = 1200, H = 675;
const NIGHT = "#01031a", NAVY = "#0a1257", BLUE = "#2938e3", CYAN = "#22d3ee", GOLD = "#ffb01f", VIOLET = "#7c3aed";
const sparkle = (x, y, s, c = GOLD) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0-20C2-6 6-2 20 0 6 2 2 6 0 20-2 6-6 2-20 0-6-2-2-6 0-20z" fill="${c}"/>`;
const base = (glowX, glowY, inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${NIGHT}"/><stop offset="1" stop-color="${NAVY}"/></linearGradient>
  <radialGradient id="glow" cx="${glowX}" cy="${glowY}" r=".55"><stop offset="0" stop-color="${BLUE}" stop-opacity=".75"/><stop offset="1" stop-color="${BLUE}" stop-opacity="0"/></radialGradient>
  <linearGradient id="elec" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${CYAN}"/><stop offset=".55" stop-color="${BLUE}"/><stop offset="1" stop-color="${VIOLET}"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffd850"/><stop offset="1" stop-color="${GOLD}"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/><rect width="${W}" height="${H}" fill="url(#glow)"/>
<g opacity=".18" stroke="#8aa0ff" stroke-width="1">${Array.from({ length: 13 }, (_, i) => `<line x1="${i * 100}" y1="0" x2="${i * 100 - 300}" y2="${H}"/>`).join("")}</g>
${inner}</svg>`;

const slides = {
  demo: base(.72, .35, `
    <g transform="translate(760 70) rotate(8)">
      <rect width="250" height="500" rx="42" fill="#0b0f1a" stroke="url(#elec)" stroke-width="8"/>
      <rect x="18" y="18" width="214" height="464" rx="28" fill="url(#elec)" opacity=".9"/>
      <rect x="40" y="60" width="120" height="16" rx="8" fill="#fff" opacity=".85"/><rect x="40" y="90" width="170" height="10" rx="5" fill="#fff" opacity=".5"/>
      <rect x="40" y="130" width="170" height="120" rx="16" fill="#fff" opacity=".22"/>
      <circle cx="125" cy="190" r="34" fill="#fff"/><path d="M114 172v36l30-18z" fill="${BLUE}"/>
      <rect x="40" y="280" width="170" height="12" rx="6" fill="#fff" opacity=".45"/><rect x="40" y="304" width="130" height="12" rx="6" fill="#fff" opacity=".35"/>
      <rect x="40" y="400" width="170" height="44" rx="22" fill="url(#gold)"/>
    </g>
    <path d="M600 560 C780 520 980 470 1160 330" stroke="url(#gold)" stroke-width="10" fill="none" stroke-linecap="round"/>
    ${sparkle(1080, 120, 1.6)}${sparkle(1130, 190, .9)}${sparkle(700, 140, .8, CYAN)}`),
  product_ad: base(.7, .45, `
    <ellipse cx="880" cy="540" rx="260" ry="50" fill="${BLUE}" opacity=".45"/><ellipse cx="880" cy="530" rx="220" ry="40" fill="url(#elec)"/>
    <polygon points="700,0 790,0 900,520 860,520" fill="#fff" opacity=".07"/><polygon points="990,0 1080,0 910,520 880,520" fill="#fff" opacity=".07"/>
    <g transform="translate(790 230)">
      <path d="M0 60 90 15 180 60v170l-90 45L0 230z" fill="url(#elec)"/><path d="M0 60l90 45 90-45M90 105v170" stroke="#fff" stroke-opacity=".55" stroke-width="5" fill="none"/>
      <path d="M45 37 135 82" stroke="url(#gold)" stroke-width="14"/>
    </g>
    ${sparkle(1060, 200, 1.3)}${sparkle(720, 250, .9)}${sparkle(1110, 420, .7, CYAN)}`),
  app_ad: base(.75, .4, `
    <g transform="translate(700 170)">
      <path d="M0 110h70l190-100v300L70 210H0z" fill="url(#elec)"/><rect x="40" y="210" width="50" height="110" rx="16" fill="${BLUE}"/>
      <path d="M300 90q50 70 0 140M340 50q90 110 0 220" stroke="url(#gold)" stroke-width="14" fill="none" stroke-linecap="round"/>
    </g>
    <g transform="translate(1020 90) rotate(-10)"><rect width="110" height="210" rx="22" fill="#0b0f1a" stroke="${CYAN}" stroke-width="5"/><rect x="12" y="14" width="86" height="182" rx="14" fill="url(#elec)"/><rect x="24" y="150" width="62" height="24" rx="12" fill="url(#gold)"/></g>
    ${sparkle(980, 470, 1.2)}${sparkle(1150, 380, .8)}`),
  birthday: base(.7, .5, `
    <g transform="translate(760 250)">
      <rect x="0" y="110" width="300" height="150" rx="24" fill="url(#elec)"/><rect x="30" y="40" width="240" height="90" rx="20" fill="${VIOLET}"/>
      <path d="M0 170q37 30 75 0t75 0 75 0 75 0" stroke="#fff" stroke-opacity=".7" stroke-width="8" fill="none"/>
      ${[70, 150, 230].map((x) => `<rect x="${x - 7}" y="-20" width="14" height="60" rx="5" fill="#fff"/><path d="M${x} -55c14 14 14 26 0 33-14-7-14-19 0-33z" fill="url(#gold)"/>`).join("")}
    </g>
    ${Array.from({ length: 26 }, (_, i) => `<rect x="${620 + ((i * 137) % 560)}" y="${30 + ((i * 89) % 210)}" width="${10 + (i % 3) * 4}" height="${18 + (i % 2) * 8}" rx="3" fill="${[GOLD, CYAN, "#fff", VIOLET][i % 4]}" transform="rotate(${(i * 37) % 90} ${620 + ((i * 137) % 560)} ${30 + ((i * 89) % 210)})" opacity=".9"/>`).join("")}
    ${sparkle(700, 480, 1.1)}`),
  music_clip: base(.7, .45, `
    <g transform="translate(640 330)">${Array.from({ length: 26 }, (_, i) => { const h = 30 + Math.abs(Math.sin(i * 0.7) * 150) + (i % 4) * 12; return `<rect x="${i * 21}" y="${-h / 2}" width="12" height="${h}" rx="6" fill="${i % 5 === 0 ? GOLD : "url(#elec)"}"/>`; }).join("")}</g>
    <g fill="url(#gold)"><circle cx="830" cy="140" r="30"/><rect x="852" y="40" width="12" height="102"/><path d="M852 40h80v26h-80z"/><circle cx="1050" cy="560" r="24"/><rect x="1068" y="470" width="10" height="92"/></g>
    ${sparkle(1120, 120, 1.3)}${sparkle(680, 560, .8, CYAN)}`),
  creator: base(.72, .4, `
    <g transform="translate(700 70)">
      <rect width="440" height="500" rx="30" fill="#0b0f1a" opacity=".55" stroke="${CYAN}" stroke-opacity=".6" stroke-width="4" stroke-dasharray="18 14"/>
      <rect x="220" y="0" width="220" height="500" rx="30" fill="url(#elec)" opacity=".85"/>
      <g opacity=".35">${Array.from({ length: 6 }, (_, r) => Array.from({ length: 4 }, (_, c) => (r + c) % 2 ? "" : `<rect x="${c * 55}" y="${r * 84}" width="55" height="84" fill="#9aa6c9"/>`).join("")).join("")}</g>
      <circle cx="220" cy="190" r="72" fill="#f4f6ff"/><path d="M80 500c0-120 62-190 140-190s140 70 140 190z" fill="#f4f6ff"/>
      <rect x="205" y="300" width="30" height="70" rx="15" fill="url(#gold)"/>
    </g>
    ${sparkle(1170, 110, 1.2)}${sparkle(670, 480, .9)}`),
};

const out = new URL("../public/hero/", import.meta.url);
mkdirSync(out, { recursive: true });
for (const [id, svg] of Object.entries(slides)) {
  const file = new URL(`${id}.webp`, out);
  await sharp(Buffer.from(svg)).resize(W, H).webp({ quality: 80 }).toFile(file.pathname);
  console.log(id, Math.round(statSync(file).size / 1024), "Ko");
}
