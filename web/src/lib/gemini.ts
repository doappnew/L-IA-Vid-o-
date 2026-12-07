import { ScreenAnalysis, GEMINI_SCHEMA, type ScreenAnalysisT } from "./analysis";

export class NotConfiguredError extends Error {
  constructor() { super("GEMINI_API_KEY n'est pas configurée sur le serveur."); }
}

export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY);
export const secondKeyPresent = () => Boolean(process.env.GEMINI_API_KEY_2);

export class QuotaError extends Error {
  constructor() { super("Limite de Gemini atteinte, réessayez dans une minute."); }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MAX_QUOTA_RETRIES = 3;

/** Délai demandé par Google (RetryInfo « 20s » ou en-tête Retry-After), 20 s par défaut. */
function retryDelayMs(res: Response, body: string): number {
  const m = /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(body);
  if (m) return Math.ceil(Number(m[1]) * 1000);
  const h = Number(res.headers.get("retry-after"));
  return h > 0 ? h * 1000 : 20_000;
}

/** Message court, sans JSON brut ni clé. */
function shortError(status: number, body: string): string {
  let msg = "";
  try { msg = JSON.parse(body)?.error?.message ?? ""; } catch {}
  msg = msg.replace(/AIza[0-9A-Za-z_-]{10,}/g, "[clé]").split(/[.\n]/)[0].slice(0, 120);
  return `Gemini a répondu ${status}${msg ? ` : ${msg}` : ""}.`;
}

/**
 * POST vers l'API Gemini avec 2 clés possibles (GEMINI_API_KEY, GEMINI_API_KEY_2).
 * 429 : bascule immédiate sur l'autre clé ; si les deux sont limitées, attend le délai
 * indiqué par Google puis réessaie (3 fois max). Les clés ne sont jamais journalisées.
 */
export async function geminiPost(path: string, body: unknown, timeoutMs = 120_000): Promise<any> {
  const keys = [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2].filter((k): k is string => Boolean(k));
  if (!process.env.GEMINI_API_KEY) throw new NotConfiguredError();
  const base = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
  const payload = JSON.stringify(body);
  for (let round = 0; round <= MAX_QUOTA_RETRIES; round++) {
    let wait = 0;
    for (const key of keys) {
      const res = await fetch(`${base}/v1beta/${path}`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(timeoutMs), body: payload,
      });
      if (res.ok) return res.json();
      const text = await res.text().catch(() => "");
      if (res.status !== 429) throw new Error(shortError(res.status, text));
      wait = Math.max(wait, retryDelayMs(res, text)); // limitée : on essaie l'autre clé
    }
    if (round < MAX_QUOTA_RETRIES) await sleep(wait);
  }
  throw new QuotaError();
}
export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

/**
 * Appel générique à Gemini avec sortie JSON imposée par un schéma.
 * Côté serveur uniquement : la clé est lue dans les variables d'environnement
 * et envoyée en en-tête, jamais dans l'URL ni au navigateur.
 */
export async function geminiJSON(opts: {
  system: string; parts: Part[]; schema: object; temperature?: number; timeoutMs?: number;
}): Promise<unknown> {
  const json = await geminiPost(`models/${geminiModel()}:generateContent`, {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: "user", parts: opts.parts }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: opts.schema,
      temperature: opts.temperature ?? 0.2,
    },
  }, opts.timeoutMs);
  const text: string | undefined = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini n'a renvoyé aucun contenu (réponse possiblement bloquée).");
  try { return JSON.parse(text); } catch { throw new Error("Gemini a renvoyé un JSON illisible."); }
}

const SYSTEM = `Tu es l'Agent Analyste de DemoStudio AI. Tu décris UNIQUEMENT ce qui est visible dans la capture d'écran fournie.
Règles strictes :
- N'invente jamais de bouton, de texte, de page ou de fonctionnalité absents de l'image.
- Recopie les textes visibles tels quels, dans leur langue d'origine.
- Les coordonnées x, y, w, h sont des fractions de l'image (0 à 1), origine en haut à gauche.
- Si quelque chose est illisible ou ambigu, indique-le dans "ambiguities" au lieu de deviner.
- "features" ne liste que des fonctionnalités démontrées par des éléments visibles.`;

export async function analyzeImage(
  bytes: Uint8Array, mimeType: string, context: { name: string; description: string },
): Promise<ScreenAnalysisT> {
  const out = await geminiJSON({
    system: SYSTEM,
    schema: GEMINI_SCHEMA,
    parts: [
      { text: `Application : ${context.name}. Description fournie par l'utilisateur : ${context.description || "(aucune)"}. Analyse cette capture.` },
      { inline_data: { mime_type: mimeType, data: Buffer.from(bytes).toString("base64") } },
    ],
  });
  return ScreenAnalysis.parse(out); // rejette toute réponse mal formée
}
