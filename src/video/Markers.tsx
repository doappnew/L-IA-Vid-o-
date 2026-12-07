import React from "react";
import { interpolate, spring, Easing } from "remotion";
import type { SequenceT } from "../schemas/storyboard";
import { MAX_ZOOM, safeScale } from "./layout";

type StepT = NonNullable<SequenceT["steps"]>[number];

/** Marqueur actif à l'instant t (le dernier déjà déclenché), -1 avant le premier. */
export const activeStep = (steps: StepT[], t: number) => steps.reduce((a, s, i) => (t >= s.startSec ? i : a), -1);

/**
 * Zoom doux unique : suit le marqueur actif (glissement progressif d'un marqueur au suivant).
 * Renvoie l'échelle et le point d'origine du zoom, en fractions de l'écran.
 */
export function stepZoom(steps: StepT[], frame: number, fps: number) {
  const center = (s: StepT) => [s.x + s.w / 2, s.y + s.h / 2];
  const i = activeStep(steps, frame / fps);
  if (i < 0) return { scale: 1, ox: 0.5, oy: 0.5 };
  const grow = spring({ frame: frame - Math.round(steps[0].startSec * fps), fps, config: { damping: 200 }, durationInFrames: 28 });
  let [ox, oy] = center(steps[i]);
  if (i > 0) {
    const k = spring({ frame: frame - Math.round(steps[i].startSec * fps), fps, config: { damping: 200 }, durationInFrames: 24 });
    const [px, py] = center(steps[i - 1]);
    ox = px + (ox - px) * k; oy = py + (oy - py) * k;
  }
  // +12 % au plus, et jamais au point de couper l'élément actif.
  const cap = safeScale(ox, oy, steps[i], MAX_ZOOM);
  return { scale: 1 + (cap - 1) * grow, ox, oy };
}

/** Calque des marqueurs, dans le repère de l'écran (W × H pixels). */
export const Markers: React.FC<{ steps: StepT[]; frame: number; fps: number; W: number; H: number; color: string }> = ({ steps, frame, fps, W, H, color }) => {
  const t = frame / fps;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}>
      {steps.map((s, i) => {
        const f = frame - Math.round(s.startSec * fps);
        if (f < 0) return null;
        const next = steps[i + 1];
        // Les marqueurs précédents s'estompent quand le suivant apparaît.
        const fade = next ? interpolate(frame, [next.startSec * fps, next.startSec * fps + 12], [1, 0.18], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
        const pop = spring({ frame: f, fps, config: { damping: 14, mass: 0.6 } });
        const cx = (s.x + s.w / 2) * W, cy = (s.y + s.h / 2) * H;
        const box = { x: s.x * W, y: s.y * H, w: s.w * W, h: s.h * H };
        const rx = Math.max(28, box.w / 2 + 14), ry = Math.max(28, box.h / 2 + 14);
        const isActive = !next || t < next.startSec;
        return (
          <g key={i} opacity={fade * Math.min(1, f / 6)}>
            {s.style === "pulse" && <Pulse cx={cx} cy={cy} rx={rx} ry={ry} f={f} pop={pop} color={color} active={isActive} />}
            {s.style === "arrow" && <Arrow box={box} f={f} fps={fps} color={color} W={W} H={H} />}
            {s.style === "badge" && <Badge x={Math.min(W - 28, Math.max(28, box.x))} y={Math.min(H - 28, Math.max(28, box.y))} n={s.number} pop={pop} color={color} />}
            {s.style === "tap" && <Tap cx={cx} cy={cy} f={f} fps={fps} color={color} />}
            {s.label && <Label cx={cx} box={box} text={s.label} pop={pop} W={W} H={H} color={color} />}
          </g>
        );
      })}
    </svg>
  );
};

// Cercle qui pulse : un anneau fixe + une onde qui s'élargit en boucle.
const Pulse: React.FC<{ cx: number; cy: number; rx: number; ry: number; f: number; pop: number; color: string; active: boolean }> = ({ cx, cy, rx, ry, f, pop, color, active }) => {
  const cycle = (f % 36) / 36, k = 0.85 + 0.15 * pop, grow = 1 + 0.3 * cycle;
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={rx * k} ry={ry * k} fill="none" stroke="#ffffff" strokeWidth={10} opacity={0.9} />
      <ellipse cx={cx} cy={cy} rx={rx * k} ry={ry * k} fill="none" stroke={color} strokeWidth={5} />
      {active && <ellipse cx={cx} cy={cy} rx={rx * grow + 10 * cycle} ry={ry * grow + 10 * cycle} fill="none" stroke={color} strokeWidth={4} opacity={0.7 * (1 - cycle)} />}
    </g>
  );
};

// Flèche qui se pose : arrive en glissant depuis l'extérieur et pointe le bord de l'élément.
const Arrow: React.FC<{ box: { x: number; y: number; w: number; h: number }; f: number; fps: number; color: string; W: number; H: number }> = ({ box, f, fps, color, W, H }) => {
  const k = interpolate(f, [0, 0.5 * fps], [0, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.back(1.6)) });
  const cy = box.y + box.h / 2;
  const fromBelow = cy < H * 0.55; // flèche venant du bas si l'élément est en haut, et inversement
  const right = box.x + box.w, fromRight = W - right > box.x; // côté qui a le plus de place
  const dx = fromRight ? 1 : -1, dy = fromBelow ? 1 : -1;
  // Pointe posée sur le coin de l'élément, côté libre.
  const tipX = fromRight ? Math.min(right, W - 12) - Math.min(18, box.w * 0.1) : Math.max(box.x, 12) + Math.min(18, box.w * 0.1);
  const tipY = fromBelow ? box.y + box.h : box.y;
  const len = Math.min(W, H) * 0.2;
  const off = (1 - k) * len * 0.8;
  const tx = tipX + dx * off, ty = tipY + dy * off;
  const ang = Math.atan2(dy * 1.2, dx);
  const tailX = tx + Math.cos(ang) * len, tailY = ty + Math.sin(ang) * len;
  const head = 22;
  const h1 = [tx + Math.cos(ang + 0.5) * head, ty + Math.sin(ang + 0.5) * head];
  const h2 = [tx + Math.cos(ang - 0.5) * head, ty + Math.sin(ang - 0.5) * head];
  return (
    <g opacity={k}>
      <line x1={tailX} y1={tailY} x2={tx} y2={ty} stroke="#ffffff" strokeWidth={13} strokeLinecap="round" />
      <polygon points={`${tx},${ty} ${h1.join(",")} ${h2.join(",")}`} fill="#ffffff" stroke="#ffffff" strokeWidth={6} strokeLinejoin="round" />
      <line x1={tailX} y1={tailY} x2={tx} y2={ty} stroke={color} strokeWidth={7} strokeLinecap="round" />
      <polygon points={`${tx},${ty} ${h1.join(",")} ${h2.join(",")}`} fill={color} />
    </g>
  );
};

// Pastille numérotée au coin de l'élément.
const Badge: React.FC<{ x: number; y: number; n: number; pop: number; color: string }> = ({ x, y, n, pop, color }) => (
  <g transform={`translate(${x} ${y}) scale(${pop})`}>
    <circle r={24} fill={color} stroke="#ffffff" strokeWidth={4} />
    <text textAnchor="middle" dominantBaseline="central" fill="#ffffff" fontSize={26} fontWeight={800} fontFamily="Inter, Helvetica, Arial, sans-serif">{n}</text>
  </g>
);

// Petit geste de toucher : un doigt (disque) se pose, appuie, puis une onde se diffuse.
const Tap: React.FC<{ cx: number; cy: number; f: number; fps: number; color: string }> = ({ cx, cy, f, fps, color }) => {
  const land = interpolate(f, [0, 0.3 * fps], [0, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const press = interpolate(f, [0.3 * fps, 0.4 * fps, 0.55 * fps], [1, 0.82, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ring = interpolate(f, [0.4 * fps, 1.1 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <g>
      {ring > 0 && ring < 1 && <circle cx={cx} cy={cy} r={22 + 50 * ring} fill="none" stroke={color} strokeWidth={5} opacity={1 - ring} />}
      <circle cx={cx + (1 - land) * 30} cy={cy + (1 - land) * 40} r={24 * press} fill="rgba(17,24,39,.55)" stroke="#ffffff" strokeWidth={3} opacity={land} />
    </g>
  );
};

// Libellé court sous (ou au-dessus de) l'élément.
const Label: React.FC<{ cx: number; box: { x: number; y: number; w: number; h: number }; text: string; pop: number; W: number; H: number; color: string }> = ({ cx, box, text, pop, W, H, color }) => {
  const fs = 24, w = Math.min(W * 0.9, text.length * fs * 0.56 + 28), h = fs + 18;
  const below = box.y + box.h + h + 16 < H;
  const x = Math.min(W - w / 2 - 8, Math.max(w / 2 + 8, cx)), y = below ? box.y + box.h + 10 : box.y - 10 - h;
  return (
    <g opacity={pop} transform={`translate(${x - w / 2} ${y})`}>
      <rect width={w} height={h} rx={h / 2} fill={color} stroke="#ffffff" strokeWidth={2} />
      <text x={w / 2} y={h / 2} textAnchor="middle" dominantBaseline="central" fill="#ffffff" fontSize={fs} fontWeight={700} fontFamily="Inter, Helvetica, Arial, sans-serif">{text}</text>
    </g>
  );
};
