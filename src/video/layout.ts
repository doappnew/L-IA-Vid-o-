// Cadrage des captures, en pixels de référence pour une vidéo 1920 × 1080 (mis à l'échelle sinon) :
// - écran (la capture) : 1010 px de haut, largeur = 1010 × ratio réel ; jamais plus de 640 px de large
//   (la hauteur est alors réduite pour garder les proportions) ; coins de 50 px ; objectFit contain ;
// - cadre : bordure de 24 px autour de l'écran (contour métallique + bordure noire), centré verticalement ;
// - centre horizontal du téléphone : 1400 px (droite), 520 px (gauche), 960 px (centre).

export const REF_W = 1920, REF_H = 1080;
export const SCREEN_H = 1010, SCREEN_MAX_W = 640, BORDER = 24, RIM = 6, SCREEN_RADIUS = 50, BUTTON = 4;
export const CENTER_X = { right: 1400, left: 520, center: 960 } as const;
export const MAX_ZOOM = 1.12, FREE_ZOOM = 1.06;
export const DEFAULT_ASPECT = 9 / 20; // si la taille de la capture est inconnue

export type Box = { x: number; y: number; w: number; h: number };
export type Side = keyof typeof CENTER_X;

/** Position et tailles exactes du téléphone (pixels de la vidéo). */
export function frameLayout(videoW: number, videoH: number, mediaW?: number, mediaH?: number, side: Side = "right") {
  const k = videoH / REF_H, kx = videoW / REF_W;
  const aspect = mediaW && mediaH && mediaW > 0 && mediaH > 0 ? mediaW / mediaH : DEFAULT_ASPECT;
  let screenH = SCREEN_H * k, screenW = screenH * aspect;
  if (screenW > SCREEN_MAX_W * k) { screenW = SCREEN_MAX_W * k; screenH = screenW / aspect; }
  const border = BORDER * k, rim = RIM * k, bezel = border - rim;
  const frameW = screenW + 2 * border, frameH = screenH + 2 * border;
  const centerX = CENTER_X[side] * kx;
  return {
    aspect, border, rim, bezel, button: BUTTON * k, screenRadius: SCREEN_RADIUS * k,
    screenW, screenH, frameW, frameH, centerX,
    frameLeft: centerX - frameW / 2, frameTop: (videoH - frameH) / 2,
  };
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
export type LayoutChoice = "auto" | "left" | "right" | "center";
export const phoneSide = (layout: LayoutChoice | undefined, index: number): Side =>
  layout === "left" || layout === "right" || layout === "center" ? layout : index % 2 === 0 ? "right" : "left";
