export default { reactStrictMode: true,
  // Une page déjà vue se rouvre immédiatement ; elle est redemandée après 30 s, ou dès qu'on enregistre quelque chose.
  experimental: { staleTimes: { dynamic: 30, static: 300 } }, serverExternalPackages: ["ffmpeg-static"],
  // Modèles de l'aperçu : téléchargés une seule fois par téléphone.
  headers: async () => [{ source: "/:dir(cadrage|selfie|decors|hero|music)/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }] }] };
