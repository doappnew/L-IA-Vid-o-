import { ScreenAnalysis, GEMINI_SCHEMA, type ScreenAnalysisT } from "./analysis";

export class NotConfiguredError extends Error {
  constructor() { super("GEMINI_API_KEY n'est pas configurée sur le serveur."); }
}

export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY);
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
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new NotConfiguredError();
  const base = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";

  const res = await fetch(`${base}/v1beta/models/${geminiModel()}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: "user", parts: opts.parts }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: opts.schema,
        temperature: opts.temperature ?? 0.2,
      },
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Gemini a répondu ${res.status}. ${t.slice(0, 200)}`);
  }
  const json = await res.json();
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
