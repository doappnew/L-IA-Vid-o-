export default { reactStrictMode: true, serverExternalPackages: ["ffmpeg-static"],
  // Modèles de l'aperçu : téléchargés une seule fois par téléphone.
  headers: async () => [{ source: "/:dir(cadrage|selfie)/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }] }] };
