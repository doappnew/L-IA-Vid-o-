// Déclenchement du workflow de rendu (.github/workflows/render.yml) côté serveur.
// Le jeton GITHUB_TOKEN n'est jamais envoyé au navigateur ni journalisé.
export const githubRepo = () => process.env.GITHUB_REPO || "doappnew/L-IA-Vid-o-";
export const githubRef = () => process.env.GITHUB_REF_NAME || "main";
export const githubConfigured = () => Boolean(process.env.GITHUB_TOKEN);

export async function dispatchRender(projectId: string, renderId: string): Promise<void> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Rendu vidéo non configuré : GITHUB_TOKEN absente côté serveur.");
  const base = process.env.GITHUB_API_URL || "https://api.github.com";
  const r = await fetch(`${base}/repos/${githubRepo()}/actions/workflows/render.yml/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json", "User-Agent": "demostudio" },
    body: JSON.stringify({ ref: githubRef(), inputs: { project_id: projectId, render_id: renderId } }),
    signal: AbortSignal.timeout(20_000),
  });
  if (r.status === 204 || r.ok) return;
  const msg = await r.text().catch(() => "");
  let detail = ""; try { detail = JSON.parse(msg)?.message ?? ""; } catch {}
  const hint = r.status === 401 ? " (jeton invalide ou expiré)" : r.status === 403 || r.status === 404 ? " (jeton sans accès « Actions : lecture et écriture » à ce dépôt, ou workflow absent de la branche)" : "";
  throw new Error(`GitHub a refusé le lancement (${r.status}${detail ? ` : ${detail.slice(0, 100)}` : ""})${hint}.`);
}
