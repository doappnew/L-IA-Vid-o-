// Visuels provisoires ORIGINAUX des cartes d'accueil (aucune image, vidéo ou texte externe).
// Dégradés animés et formes aux couleurs du logo : bleu nuit, bleu électrique, or.
// Chaque mouvement est périodique sur toute la durée : la vidéo boucle sans à-coup.
import React from "react";
import { AbsoluteFill, Composition, registerRoot, useCurrentFrame, useVideoConfig } from "remotion";

const NIGHT = "#01031a", BLUE = "#2938e3", ELECTRIC = "#4a5bff", GOLD = "#ffb01f", VIOLET = "#6c3cff";
export const LOOP_SEC = 6, LOOP_FPS = 24, W = 720, H = 1280;
const TAU = Math.PI * 2;

/** Phase 0..1 de la boucle, et sinus/cosinus périodiques. */
const useLoop = () => { const f = useCurrentFrame(); const { durationInFrames } = useVideoConfig(); return f / durationInFrames; };
const s = (p: number, k = 1, o = 0) => Math.sin(TAU * (k * p + o));
const c = (p: number, k = 1, o = 0) => Math.cos(TAU * (k * p + o));

const Backdrop: React.FC<{ p: number; hue?: string }> = ({ p, hue = BLUE }) => (
  <AbsoluteFill style={{ background: NIGHT }}>
    <AbsoluteFill style={{ background: `radial-gradient(60% 45% at ${50 + 18 * s(p)}% ${32 + 8 * c(p)}%, ${hue}cc, transparent 70%)` }} />
    <AbsoluteFill style={{ background: `radial-gradient(50% 35% at ${45 - 20 * s(p, 1, 0.3)}% ${78 + 6 * s(p, 2)}%, ${VIOLET}99, transparent 70%)` }} />
    <AbsoluteFill style={{ background: `radial-gradient(28% 18% at ${75 + 10 * c(p, 1, 0.2)}% ${18 + 5 * s(p, 1, 0.6)}%, ${GOLD}55, transparent 70%)` }} />
    {/* Grain de lumière : petites étoiles qui scintillent */}
    {Array.from({ length: 26 }, (_, i) => {
      const x = (i * 137.5) % 100, y = (i * 61.8 * 1.7) % 100, a = 0.25 + 0.35 * (0.5 + 0.5 * s(p, 1 + (i % 3), i / 7));
      return <div key={i} style={{ position: "absolute", left: `${x}%`, top: `${y}%`, width: 4 + (i % 3) * 2, height: 4 + (i % 3) * 2, borderRadius: 99, background: i % 5 === 0 ? GOLD : "#ffffff", opacity: a }} />;
    })}
  </AbsoluteFill>
);

const Glass: React.FC<{ style: React.CSSProperties; children?: React.ReactNode }> = ({ style, children }) => (
  <div style={{ position: "absolute", borderRadius: 28, background: "rgba(255,255,255,.08)", border: "2px solid rgba(255,255,255,.22)", boxShadow: "0 30px 80px rgba(0,0,0,.45)", ...style }}>{children}</div>
);
const Bar: React.FC<{ w: string; top: number; color?: string; o?: number }> = ({ w, top, color = "rgba(255,255,255,.55)", o = 1 }) => (
  <div style={{ position: "absolute", left: 24, top, width: w, height: 16, borderRadius: 8, background: color, opacity: o }} />
);

/* ---------- Démo : téléphone, écrans qui défilent, point de toucher doré ---------- */
const Demo: React.FC = () => {
  const p = useLoop();
  const pw = 300, ph = 620, x = (W - pw) / 2, y = 250 + 14 * s(p);
  return (
    <AbsoluteFill><Backdrop p={p} />
      <Glass style={{ left: x, top: y, width: pw, height: ph, borderRadius: 48, background: "#0b1030", border: "8px solid #1d2560", overflow: "hidden" }}>
        {[0, 1, 2].map((k) => {
          const off = ((p * 3 + k) % 3) - 1; // défilement continu des 3 écrans
          return (
            <div key={k} style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", transform: `translateY(${off * ph}px)`, background: `linear-gradient(180deg, ${[BLUE, VIOLET, "#1b2a8f"][k]}, ${NIGHT})` }}>
              <Bar w="60%" top={60} color="#ffffff" /><Bar w="40%" top={92} o={0.6} />
              {[0, 1, 2, 3].map((r) => <div key={r} style={{ position: "absolute", left: 24, right: 24, top: 150 + r * 92, height: 72, borderRadius: 18, background: "rgba(255,255,255,.12)" }} />)}
              <div style={{ position: "absolute", left: 40, right: 40, bottom: 50, height: 56, borderRadius: 28, background: GOLD }} />
            </div>
          );
        })}
      </Glass>
      <div style={{ position: "absolute", left: x + pw * (0.5 + 0.3 * s(p, 2)), top: y + ph * (0.55 + 0.2 * c(p, 1)), width: 54, height: 54, marginLeft: -27, marginTop: -27, borderRadius: 99,
        border: `5px solid ${GOLD}`, boxShadow: `0 0 ${20 + 20 * (0.5 + 0.5 * s(p, 4))}px ${GOLD}`, opacity: 0.9 }} />
    </AbsoluteFill>
  );
};

/* ---------- Créateur : silhouette, décor qui change derrière (remplacement d'arrière-plan) ---------- */
const Creator: React.FC = () => {
  const p = useLoop();
  const bgs = [`linear-gradient(160deg, ${BLUE}, ${NIGHT})`, `linear-gradient(160deg, ${VIOLET}, #2b1055)`, `linear-gradient(160deg, #0f5132, ${NIGHT})`];
  const k = Math.floor(p * 3) % 3, t = (p * 3) % 1, wipe = Math.min(1, t / 0.25);
  return (
    <AbsoluteFill><Backdrop p={p} hue={ELECTRIC} />
      <Glass style={{ left: 70, top: 230, width: W - 140, height: 760, overflow: "hidden", borderRadius: 40 }}>
        <div style={{ position: "absolute", inset: 0, background: bgs[(k + 2) % 3] }} />
        <div style={{ position: "absolute", inset: 0, background: bgs[k], clipPath: `inset(0 ${100 - wipe * 100}% 0 0)` }} />
        {wipe < 1 && <div style={{ position: "absolute", top: 0, bottom: 0, left: `${wipe * 100}%`, width: 6, background: GOLD, boxShadow: `0 0 24px ${GOLD}` }} />}
        {/* silhouette */}
        <div style={{ position: "absolute", left: "50%", bottom: -40, transform: `translateX(-50%) translateY(${6 * s(p, 2)}px)` }}>
          <div style={{ width: 170, height: 170, borderRadius: 99, background: "#f3c9a8", margin: "0 auto", position: "relative" }}>
            <div style={{ position: "absolute", inset: "-14px -10px 70px", borderRadius: "90px 90px 40px 40px", background: "#2a1b12" }} />
          </div>
          <div style={{ width: 380, height: 300, borderRadius: "190px 190px 0 0", background: GOLD, marginTop: 12 }} />
        </div>
      </Glass>
      {/* ondes de la voix d'origine */}
      {[0, 1, 2].map((i) => <div key={i} style={{ position: "absolute", left: W / 2 - 60 - i * 40, top: 1050 - i * 0, width: 120 + i * 80, height: 120 + i * 80, marginTop: -i * 40,
        borderRadius: 999, border: `4px solid ${GOLD}`, opacity: 0.5 * (1 - ((p * 2 + i / 3) % 1)), transform: `scale(${0.6 + 0.6 * ((p * 2 + i / 3) % 1)})` }} />)}
    </AbsoluteFill>
  );
};

/* ---------- Publicité produit : boîte qui tourne, étiquette dorée, éclats ---------- */
const Product: React.FC = () => {
  const p = useLoop();
  const rot = 360 * p;
  return (
    <AbsoluteFill><Backdrop p={p} hue="#3a2bd6" />
      <div style={{ position: "absolute", left: W / 2 - 160, top: 430 + 20 * s(p), width: 320, height: 320, perspective: 1200 }}>
        <div style={{ width: "100%", height: "100%", position: "relative", transformStyle: "preserve-3d", transform: `rotateX(-18deg) rotateY(${rot}deg)` }}>
          {[0, 90, 180, 270].map((a, i) => (
            <div key={a} style={{ position: "absolute", inset: 0, transform: `rotateY(${a}deg) translateZ(160px)`, borderRadius: 24,
              background: `linear-gradient(135deg, ${[BLUE, VIOLET, ELECTRIC, "#1b2a8f"][i]}, ${NIGHT})`, border: "3px solid rgba(255,255,255,.35)" }}>
              <div style={{ position: "absolute", left: "30%", right: "30%", top: "38%", height: 26, borderRadius: 13, background: GOLD }} />
            </div>
          ))}
          <div style={{ position: "absolute", inset: 0, transform: "rotateX(90deg) translateZ(160px)", borderRadius: 24, background: ELECTRIC }} />
        </div>
      </div>
      <div style={{ position: "absolute", left: W / 2 + 110, top: 360 + 10 * c(p, 2), width: 150, height: 74, borderRadius: "14px 37px 37px 14px", background: GOLD, transform: `rotate(${-12 + 6 * s(p)}deg)`, boxShadow: "0 16px 40px rgba(0,0,0,.4)" }}>
        <div style={{ position: "absolute", left: 16, top: 26, width: 22, height: 22, borderRadius: 99, background: NIGHT }} />
      </div>
      {Array.from({ length: 8 }, (_, i) => {
        const a = TAU * (i / 8 + p), r = 300 + 20 * s(p, 3, i / 8);
        return <div key={i} style={{ position: "absolute", left: W / 2 + r * Math.cos(a) - 10, top: 590 + r * Math.sin(a) * 0.6 - 10, width: 20, height: 20, background: i % 2 ? GOLD : "#fff",
          transform: "rotate(45deg)", opacity: 0.5 + 0.5 * s(p, 2, i / 4) }} />;
      })}
    </AbsoluteFill>
  );
};

/* ---------- Publicité application : écrans en éventail, toucher, flèche d'action ---------- */
const AppAd: React.FC = () => {
  const p = useLoop();
  return (
    <AbsoluteFill><Backdrop p={p} />
      {[-1, 0, 1].map((k) => (
        <Glass key={k} style={{ left: W / 2 - 130 + k * 150, top: 330 + Math.abs(k) * 60 + 12 * s(p, 1, k / 3), width: 260, height: 520, borderRadius: 36,
          transform: `rotate(${k * (12 + 3 * s(p))}deg)`, background: `linear-gradient(180deg, ${k === 0 ? BLUE : "#1b2a8f"}, ${NIGHT})`, zIndex: k === 0 ? 2 : 1 }}>
          <Bar w="55%" top={50} color="#fff" /><Bar w="35%" top={80} o={0.5} />
          <div style={{ position: "absolute", left: 24, right: 24, top: 130, height: 180, borderRadius: 20, background: k === 0 ? `linear-gradient(135deg, ${GOLD}, #ff7a1f)` : "rgba(255,255,255,.14)" }} />
          <div style={{ position: "absolute", left: 24, right: 24, top: 330, height: 60, borderRadius: 16, background: "rgba(255,255,255,.12)" }} />
          <div style={{ position: "absolute", left: 40, right: 40, bottom: 34, height: 52, borderRadius: 26, background: k === 0 ? GOLD : "rgba(255,255,255,.2)",
            transform: k === 0 ? `scale(${1 + 0.06 * Math.max(0, s(p, 2))})` : undefined }} />
        </Glass>
      ))}
      <div style={{ position: "absolute", left: W / 2 - 34, top: 900 + 30 * Math.abs(s(p, 2)), width: 68, height: 68, borderRadius: 99, background: "rgba(255,255,255,.25)", border: "4px solid #fff", zIndex: 3 }} />
    </AbsoluteFill>
  );
};

/* ---------- Anniversaire : ballons qui montent, confettis, gâteau ---------- */
const Birthday: React.FC = () => {
  const p = useLoop();
  const cols = [GOLD, ELECTRIC, VIOLET, "#ff5fa2", "#ffffff"];
  return (
    <AbsoluteFill><Backdrop p={p} hue={VIOLET} />
      {Array.from({ length: 7 }, (_, i) => {
        const y = H + 200 - ((p + i / 7) % 1) * (H + 500), x = 60 + ((i * 97) % 600) + 30 * s(p, 2, i / 7);
        return (
          <div key={i} style={{ position: "absolute", left: x, top: y }}>
            <div style={{ width: 110, height: 136, borderRadius: "50% 50% 48% 48%", background: `radial-gradient(35% 30% at 35% 30%, #ffffffaa, ${cols[i % 5]} 60%)` }} />
            <div style={{ width: 2, height: 160, background: "rgba(255,255,255,.5)", margin: "0 auto" }} />
          </div>
        );
      })}
      {Array.from({ length: 40 }, (_, i) => {
        const y = ((p + (i * 0.37) % 1) % 1) * H, x = (i * 53) % W;
        return <div key={i} style={{ position: "absolute", left: x + 20 * s(p, 3, i / 9), top: y, width: 14, height: 8, background: cols[i % 5], transform: `rotate(${360 * p * (i % 2 ? 2 : -2) + i * 20}deg)`, opacity: 0.85 }} />;
      })}
      {/* gâteau */}
      <div style={{ position: "absolute", left: W / 2 - 170, top: 820 }}>
        {[0, 1, 2].map((i) => <div key={i} style={{ position: "absolute", left: 22 * i + 10, top: 64 + i * 0, width: 340 - 44 * i, height: 0 }} />)}
        <div style={{ position: "absolute", left: 0, top: 120, width: 340, height: 130, borderRadius: 26, background: `linear-gradient(180deg, ${GOLD}, #e08a00)` }} />
        <div style={{ position: "absolute", left: 50, top: 40, width: 240, height: 96, borderRadius: 22, background: "#ffffff" }} />
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ position: "absolute", left: 100 + i * 60, top: -10 }}>
            <div style={{ width: 16, height: 50, borderRadius: 6, background: ELECTRIC }} />
            <div style={{ position: "absolute", left: -4, top: -34 + 3 * s(p, 6, i / 3), width: 24, height: 34, borderRadius: "50% 50% 50% 50% / 60% 60% 40% 40%", background: GOLD, boxShadow: `0 0 24px ${GOLD}` }} />
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

/* ---------- Clip musical : égaliseur, ondes, note dorée ---------- */
const Music: React.FC = () => {
  const p = useLoop();
  const n = 13;
  return (
    <AbsoluteFill><Backdrop p={p} hue={ELECTRIC} />
      {[0, 1, 2, 3].map((i) => {
        const t = (p * 2 + i / 4) % 1;
        return <div key={i} style={{ position: "absolute", left: W / 2, top: 560, width: 600, height: 600, marginLeft: -300, marginTop: -300, borderRadius: 999,
          border: `3px solid ${i % 2 ? GOLD : "#ffffff"}`, transform: `scale(${0.2 + t})`, opacity: 0.6 * (1 - t) }} />;
      })}
      <div style={{ position: "absolute", left: 60, right: 60, top: 820, height: 260, display: "flex", alignItems: "flex-end", gap: 12 }}>
        {Array.from({ length: n }, (_, i) => {
          const h = 0.25 + 0.75 * Math.abs(s(p, 4 + (i % 3), i / n) * c(p, 2, i / 5));
          return <div key={i} style={{ flex: 1, height: `${h * 100}%`, borderRadius: 10, background: `linear-gradient(0deg, ${BLUE}, ${i % 4 === 0 ? GOLD : ELECTRIC})` }} />;
        })}
      </div>
      <div style={{ position: "absolute", left: W / 2 - 70, top: 430 + 20 * s(p, 2), transform: `rotate(${8 * s(p)}deg)` }}>
        <div style={{ position: "absolute", left: 0, top: 150, width: 90, height: 70, borderRadius: "50%", background: GOLD, transform: "rotate(-20deg)" }} />
        <div style={{ position: "absolute", left: 74, top: 0, width: 16, height: 190, background: GOLD, borderRadius: 4 }} />
        <div style={{ position: "absolute", left: 74, top: 0, width: 80, height: 50, borderRadius: "0 30px 0 30px", background: GOLD }} />
      </div>
    </AbsoluteFill>
  );
};

export const CARDS = { demo: Demo, creator: Creator, product_ad: Product, app_ad: AppAd, birthday: Birthday, music_clip: Music } as const;

const RootHero: React.FC = () => (
  <>
    {Object.entries(CARDS).map(([id, C]) => (
      <Composition key={id} id={`card-${id.replace("_", "-")}`} component={C} width={W} height={H} fps={LOOP_FPS} durationInFrames={LOOP_SEC * LOOP_FPS} />
    ))}
  </>
);
registerRoot(RootHero);
