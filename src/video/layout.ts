// Cadrage des captures : le cadre du téléphone prend les proportions RÉELLES de la capture
// (affichée en entier, objectFit contain), dans une zone plafonnée à 86 % de la hauteur
// et 42 % de la largeur de la vidéo. Le zoom ne coupe jamais l'élément visé.

export const MAX_H = 0.86, MAX_W = 0.42, BEZEL = 0.016, RIM = 0.006, BUTTON = 0.006, MAX_ZOOM = 1.12, FREE_ZOOM = 1.06;
export const DEFAULT_ASPECT = 9 / 19.5; // si la taille de la capture est inconnue

export type Box = { x: number; y: number; w: number; h: number };

/** Taille du cadre (avec bordure) et de la zone d'affichage, en pixels de la vidéo. */
export function frameLayout(videoW: number, videoH: number, mediaW?: number, mediaH?: number) {
  const aspect = mediaW && mediaH && mediaW > 0 && mediaH > 0 ? mediaW / mediaH : DEFAULT_ASPECT;
  // Contour métallique (rim) + bordure noire intérieure (bezel) ; boutons latéraux en saillie.
  const unit = videoH * MAX_H;
  const rim = Math.max(3, Math.round(unit * RIM)), bezel = Math.max(6, Math.round(unit * BEZEL)), button = Math.max(3, Math.round(unit * BUTTON));
  const border = rim + bezel;
  const maxScreenH = videoH * MAX_H - 2 * border, maxScreenW = videoW * MAX_W - 2 * border - 2 * button;
  let screenH = maxScreenH, screenW = screenH * aspect;
  if (screenW > maxScreenW) { screenW = maxScreenW; screenH = screenW / aspect; }
  return { aspect, rim, bezel, button, screenW, screenH, frameW: screenW + 2 * border, frameH: screenH + 2 * border };
}

/**
 * Zoom maximal (≤ cap) autour du point (ox, oy) qui garde la zone `keep` entièrement visible.
 * Avec une échelle s et une origine o, la partie visible va de o·(1 − 1/s) à o + (1 − o)/s.
 */
export function safeScale(ox: number, oy: number, keep: Box | null, cap = MAX_ZOOM, margin = 0.03): number {
  if (!keep) return cap;
  const x0 = Math.max(0, keep.x - margin), x1 = Math.min(1, keep.x + keep.w + margin);
  const y0 = Math.max(0, keep.y - margin), y1 = Math.min(1, keep.y + keep.h + margin);
  let s = cap;
  const lim = (lo: number, hi: number, o: number) => {
    if (lo < o && o > 0) s = Math.min(s, 1 / Math.max(1e-6, 1 - lo / o));
    if (hi > o && o < 1) s = Math.min(s, (1 - o) / Math.max(1e-6, hi - o));
  };
  lim(x0, x1, ox); lim(y0, y1, oy);
  return Math.max(1, s);
}

/** Côté du téléphone : « auto » alterne (scènes impaires à droite, paires à gauche). */
export type LayoutChoice = "auto" | "left" | "right";
export const phoneSide = (layout: LayoutChoice | undefined, index: number): "left" | "right" =>
  layout === "left" || layout === "right" ? layout : index % 2 === 0 ? "right" : "left";
