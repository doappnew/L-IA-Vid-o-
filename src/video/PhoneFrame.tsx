import React from "react";

// Téléphone générique (aucune marque) : contour métallique fin + bordure noire = 24 px autour de l'écran,
// coins arrondis (écran 50 px, extérieur 74 px), ombre douce, deux petits boutons latéraux, caméra discrète
// dans la bordure du haut. La capture est affichée entière : rien n'est dessiné dessus (pas de barre d'état),
// hormis un reflet très léger.
export const PhoneFrame: React.FC<{
  children: React.ReactNode; screenW: number; screenH: number; rim: number; bezel: number; button: number; screenRadius: number;
  shadow?: string; glare?: string; light?: boolean;
}> = ({ children, screenW, screenH, rim, bezel, button, screenRadius, shadow = "0 30px 80px rgba(0,0,0,.5)", glare = "rgba(255,255,255,.06)", light = false }) => {
  const border = rim + bezel;
  const width = screenW + 2 * border, height = screenH + 2 * border;
  const outerR = screenRadius + border, innerR = screenRadius + bezel;
  const metal = "linear-gradient(135deg, #d9dde3 0%, #8e949c 22%, #f2f4f7 48%, #7d838b 74%, #c8ccd2 100%)";
  const btn = (top: number, len: number, side: "left" | "right"): React.CSSProperties => ({
    position: "absolute", top: height * top, height: height * len, width: button + rim, [side]: -button,
    borderRadius: button, background: metal,
    boxShadow: `inset ${side === "left" ? 1 : -1}px 0 1px rgba(255,255,255,.7), inset ${side === "left" ? -1 : 1}px 0 2px rgba(0,0,0,.35)`,
  });
  const cam = Math.max(4, bezel * 0.45);
  return (
    <div style={{ position: "relative", width, height }}>
      <div style={btn(0.22, 0.08, "left")} />
      <div style={btn(0.26, 0.11, "right")} />
      <div style={{ position: "absolute", inset: 0, borderRadius: outerR, background: metal, padding: rim, boxShadow: shadow, boxSizing: "border-box" }}>
        <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: innerR, background: "#050608", padding: bezel, boxSizing: "border-box",
          boxShadow: `inset 0 0 0 1px ${light ? "rgba(0,0,0,.6)" : "rgba(255,255,255,.08)"}` }}>
          {/* Caméra frontale discrète, dans la bordure du haut (hors de la capture) */}
          <div style={{ position: "absolute", top: (bezel - cam) / 2, left: "50%", transform: "translateX(-50%)", width: cam, height: cam, borderRadius: "50%",
            background: "radial-gradient(circle at 35% 35%, #3a4660 0%, #0b0d12 60%)" }} />
          <div style={{ position: "relative", width: screenW, height: screenH, borderRadius: screenRadius, overflow: "hidden", background: "#000" }}>
            {children}
            <div style={{ position: "absolute", inset: 0, pointerEvents: "none",
              background: `linear-gradient(115deg, ${glare} 0%, rgba(255,255,255,0) 38%, rgba(255,255,255,0) 100%)` }} />
          </div>
        </div>
      </div>
    </div>
  );
};
