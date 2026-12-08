// Garde « l'IA n'invente rien » : un texte proposé par l'IA ne peut contenir un chiffre, un prix,
// un pourcentage ou une promesse forte que s'ils figurent déjà dans les sources
// (analyse des médias, description et champs écrits par l'utilisateur).

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, " ");

/** Mots de promesse refusés s'ils ne sont pas dans les sources. */
export const PROMISES = [
  "meilleur*", "n°1", "numero 1", "numero un", "leader*", "garanti*", "gratuit*", "100%", "prouve*", "certifie*", "officiel*",
  "miracle*", "unique au monde", "le plus", "la plus", "les plus", "jamais vu", "revolutionnaire*", "illimite*", "sans risque",
  "rembourse*", "clinique*", "best", "free", "guarantee*", "proven", "#1", "number one",
];

/** Nombres, prix et pourcentages présents dans un texte (forme normalisée). */
export function numbersIn(t: string): string[] {
  return [...norm(t).matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0].replace(",", "."));
}

const CURRENCY = /[€$£]|\b(eur|euros?|usd|dollars?|fcfa|cfa|xof|mad|dh|dzd|tnd)\b/i;

/** Éléments non justifiés par les sources (liste vide = texte accepté). */
export function unsupportedClaims(text: string, sources: string[]): string[] {
  const src = norm(sources.join(" \n "));
  const srcNums = new Set(numbersIn(src));
  const t = norm(text);
  const bad: string[] = [];
  for (const n of numbersIn(t)) if (!srcNums.has(n)) bad.push(n);
  for (const p of PROMISES) {
    const stem = p.endsWith("*"), w = stem ? p.slice(0, -1) : p;
    const re = new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\#%]/g, "\\$&")}${stem ? "[a-z]*" : ""}($|[^a-z0-9])`);
    const m = re.exec(t);
    if (m && !re.test(src)) bad.push(m[0].replace(/^[^a-z0-9#n]+|[^a-z0-9%]+$/g, ""));
  }
  if (CURRENCY.test(text) && !CURRENCY.test(sources.join(" "))) bad.push("prix ou devise");
  return [...new Set(bad)];
}

/** Message d'erreur en français, ou null. */
export function claimsError(label: string, text: string, sources: string[]): string | null {
  const bad = unsupportedClaims(text, sources);
  return bad.length ? `${label} : « ${bad.join(" », « ")} » ne figure ni dans vos médias ni dans ce que vous avez écrit.` : null;
}
