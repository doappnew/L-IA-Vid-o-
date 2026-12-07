import { ScreenAnalysis, GEMINI_SCHEMA, type ScreenAnalysisT } from "./analysis";

export class NotConfiguredError extends Error {
  constructor() { super("GEMINI_API_KEY n'est pas configurée sur le serveur."); }
}

export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY);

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
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new NotConfiguredError();
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const base = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";

  const res = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: "user", parts: [
        { text: `Application : ${context.name}. Description fournie par l'utilisateur : ${context.description || "(aucune)"}. Analyse cette capture.` },
        { inline_data: { mime_type: mimeType, data: Buffer.from(bytes).toString("base64") } },
      ] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: GEMINI_SCHEMA, temperature: 0.2 },
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Gemini a répondu ${res.status}. ${t.slice(0, 200)}`);
  }
  const json = await res.json();
  const text: string | undefined = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini n'a renvoyé aucun contenu (image possiblement bloquée).");
  return ScreenAnalysis.parse(JSON.parse(text)); // rejette toute réponse mal formée
}
