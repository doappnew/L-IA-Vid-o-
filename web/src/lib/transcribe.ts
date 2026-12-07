import { geminiPost, geminiModel } from "./gemini";

/** Mots normalisés (minuscules, sans accents ni ponctuation). */
export function words(t: string): string[] {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[’']/g, "").split(/[^a-z0-9]+/).filter(Boolean);
}

/** Mots entendus qui ne sont pas dans le texte de la scène (consigne lue, ajouts). Tolérance pour les petites erreurs de transcription. */
export function compareTranscript(expected: string, heard: string) {
  const left = new Map<string, number>();
  for (const w of words(expected)) left.set(w, (left.get(w) ?? 0) + 1);
  const extra: string[] = [];
  for (const w of words(heard)) { const n = left.get(w) ?? 0; if (n > 0) left.set(w, n - 1); else extra.push(w); }
  const tolerance = Math.max(2, Math.ceil(words(expected).length * 0.15));
  return { extra, heardWords: words(heard).length, ok: extra.length <= tolerance };
}

/** Transcription de l'audio par Gemini (deux clés et pauses de quota gérées par geminiPost). */
export async function transcribe(wav: Uint8Array): Promise<string> {
  const json = await geminiPost(`models/${geminiModel()}:generateContent`, {
    contents: [{ role: "user", parts: [
      { inline_data: { mime_type: "audio/wav", data: Buffer.from(wav).toString("base64") } },
      { text: "Transcribe this speech verbatim. Output only the spoken words, nothing else." },
    ] }],
    generationConfig: { temperature: 0 },
  });
  const t = (json?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? "").join(" ").trim();
  if (!t) throw new Error("transcription vide");
  return t;
}

export async function verifyVoice(wav: Uint8Array, text: string) {
  const heard = await transcribe(wav);
  return { heard, ...compareTranscript(text, heard) };
}
