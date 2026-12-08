/** État affiché d'un projet : le dernier rendu prime sur le statut du projet. */
export type StateKey = "draft" | "analyzing" | "storyboard_ready" | "rendering" | "done" | "failed";
export type ProjectState = { key: StateKey; label: string };

const LABELS: Record<StateKey, string> = {
  draft: "Brouillon", analyzing: "Analyse", storyboard_ready: "Storyboard prêt",
  rendering: "Rendu en cours", done: "Terminé", failed: "Échec",
};

export function projectState(status: string | null | undefined, render?: { status: string } | null): ProjectState {
  const r = render?.status;
  if (r === "queued" || r === "running") return { key: "rendering", label: LABELS.rendering };
  if (r === "done") return { key: "done", label: LABELS.done };
  if (r === "failed") return { key: "failed", label: "Échec du rendu" };
  const k = (status && status in LABELS ? status : "draft") as StateKey;
  return { key: k, label: LABELS[k] };
}

/** État d'un rendu dans « Mes vidéos ». */
export function renderLabel(status: string, progress?: number | null): string {
  if (status === "done") return "Terminé";
  if (status === "running") return `Rendu en cours${progress ? ` · ${progress} %` : ""}`;
  if (status === "queued") return "En file d'attente";
  if (status === "failed") return "Échec";
  return status;
}
