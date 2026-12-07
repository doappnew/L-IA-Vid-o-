// État de la configuration serveur. Ne renvoie jamais la valeur d'une clé, seulement sa présence.
export function configStatus() {
  return {
    supabase: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    gemini: Boolean(process.env.GEMINI_API_KEY),
    geminiSecondKey: Boolean(process.env.GEMINI_API_KEY_2),
    geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    github: Boolean(process.env.GITHUB_TOKEN),
    ttsModel: process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts",
  };
}
