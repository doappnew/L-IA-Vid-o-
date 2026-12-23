// Cadrage automatique au toucher, dans un fil séparé (public/cadrage/worker.js) : l'écran ne se fige pas.
import { maskPolygon, type Pt } from "./contour";
export type Choice = { p: Pt[]; share: number; score: number };
export type FramingEvent = { type: "load"; part: number } | { type: "study" } | { type: "ready" } | { type: "spot"; x: number; y: number } | { type: "error"; message: string };

export class Framing {
  private w: Worker; private id = 0; private asks = 0; private wait = new Map<number, (c: Choice[]) => void>();
  constructor(private on: (e: FramingEvent) => void, private maxPoints: number) {
    this.w = new Worker("/cadrage/worker.js"); this.w.onerror = () => on({ type: "error", message: "moteur" });
    this.w.onmessage = ({ data: d }) => {
      if (d.type === "load") on(d); else if (d.id !== this.id) return;
      else if (d.type === "mask") { this.wait.get(d.ask)?.(this.choices(d)); this.wait.delete(d.ask); }
      else { if (d.type === "error") { this.wait.forEach((f) => f([])); this.wait.clear(); } on(d); }
    };
  }
  /** Du plus petit cadrage au plus grand, sans doublon. */
  private choices(d: { masks: Float32Array; scores: number[]; w: number; h: number }): Choice[] {
    const Q = 192, out: Choice[] = [];
    for (let k = 0; k < 3; k++) { const c = maskPolygon(d.masks.subarray(k * Q * Q, (k + 1) * Q * Q), Q, d.w, d.h, this.maxPoints); if (c && d.scores[k] > 0.5) out.push({ ...c, score: d.scores[k] }); }
    out.sort((a, b) => a.share - b.share);
    return out.filter((c, i) => { const n = out[i + 1]; return !n || c.share < n.share * 0.88; });
  }
  /** Nouvelle image à étudier. */
  study(c: HTMLCanvasElement) {
    this.id++; this.wait.forEach((f) => f([])); this.wait.clear(); const k = Math.min(1, 768 / Math.max(c.width, c.height)), s = document.createElement("canvas"); s.width = Math.round(c.width * k); s.height = Math.round(c.height * k);
    const g = s.getContext("2d")!; g.drawImage(c, 0, 0, s.width, s.height); const pixels = g.getImageData(0, 0, s.width, s.height).data;
    this.w.postMessage({ type: "image", id: this.id, pixels, width: s.width, height: s.height }, [pixels.buffer]);
  }
  /** Cadrages possibles de l'objet touché. */
  touch(x: number, y: number, box?: { l: number; t: number; r: number; b: number }): Promise<Choice[]> { const ask = ++this.asks; return new Promise((r) => { this.wait.set(ask, r); this.w.postMessage({ type: "point", id: this.id, ask, x, y, box }); }); }
  scan(points: Pt[]) { this.w.postMessage({ type: "scan", id: this.id, points }); }
  close() { this.w.terminate(); }
}
