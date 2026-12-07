import React from "react";

// Téléphone générique réaliste (aucune marque) aux proportions RÉELLES de la capture :
// contour métallique fin, bordure noire, caméra frontale et haut-parleur discrets dans la bordure,
// boutons latéraux en relief, reflet très léger. La capture est affichée entière et inchangée :
// rien n'est dessiné par-dessus (ni fausse barre d'état, ni horloge), hormis le reflet.
export const PhoneFrame: React.FC<{
  children: React.ReactNode; width: number; height: number; rim: number; bezel: number; button: number;
  shadow?: string; glare?: string; light?: boolean;
}> = ({ children, width, height, rim, bezel, button, shadow = "0 40px 120px rgba(0,0,0,.55)", glare = "rgba(255,255,255,.06)", light = false }) => {
  const radius = Math.min(width, height) * 0.1;
  const inner = Math.max(4, radius - rim);
  const screenR = Math.max(3, inner - bezel * 0.6);
  const metal = "linear-gradient(135deg, #d9dde3 0%, #8e949c 22%, #f2f4f7 48%, #7d838b 74%, #c8ccd2 100%)";
  const portrait = height >= width;
  // Boutons : volume (2) d'un côté, alimentation de l'autre ; sur le grand côté.
  const side = portrait ? height : width;
  const btn = (pos: number, len: number, edge: "a" | "b"): React.CSSProperties => portrait
    ? { position: "absolute", top: side * pos, height: side * len, width: button + rim, [edge === "a" ? "left" : "right"]: -button, borderRadius: button, background: metal,
        boxShadow: `inset ${edge === "a" ? "1px" : "-1px"} 0 1px rgba(255,255,255,.7), inset ${edge === "a" ? "-1px" : "1px"} 0 2px rgba(0,0,0,.35)` }
    : { position: "absolute", left: side * pos, width: side * len, height: button + rim, [edge === "a" ? "top" : "bottom"]: -button, borderRadius: button, background: metal,
        boxShadow: "inset 0 1px 1px rgba(255,255,255,.7), inset 0 -1px 2px rgba(0,0,0,.35)" };
  const top = portrait; // caméra et haut-parleur dans la bordure du petit côté
  const cam = Math.max(5, bezel * 0.5);
  return (
    <div style={{ position: "relative", width, height, flex: "none" }}>
      <div style={btn(0.2, 0.07, "a")} />
      <div style={btn(0.29, 0.07, "a")} />
      <div style={btn(0.24, 0.1, "b")} />
      {/* Contour métallique */}
      <div style={{ position: "absolute", inset: 0, borderRadius: radius, background: metal, padding: rim, boxShadow: shadow }}>
        {/* Bordure noire intérieure */}
        <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: inner, background: "#050608", padding: bezel,
          boxShadow: `inset 0 0 0 1px ${light ? "rgba(0,0,0,.6)" : "rgba(255,255,255,.08)"}` }}>
          {/* Haut-parleur fin et caméra frontale, dans la bordure (hors de la capture) */}
          <div style={top
            ? { position: "absolute", top: (bezel - Math.max(2, bezel * 0.18)) / 2, left: "50%", transform: "translateX(-50%)", width: width * 0.16, height: Math.max(2, bezel * 0.18), borderRadius: 4, background: "#1d2026" }
            : { position: "absolute", left: (bezel - Math.max(2, bezel * 0.18)) / 2, top: "50%", transform: "translateY(-50%)", height: height * 0.16, width: Math.max(2, bezel * 0.18), borderRadius: 4, background: "#1d2026" }} />
          <div style={top
            ? { position: "absolute", top: (bezel - cam) / 2, left: `calc(50% + ${width * 0.11}px)`, width: cam, height: cam, borderRadius: "50%", background: "radial-gradient(circle at 35% 35%, #3a4660 0%, #0b0d12 60%)" }
            : { position: "absolute", left: (bezel - cam) / 2, top: `calc(50% + ${height * 0.11}px)`, width: cam, height: cam, borderRadius: "50%", background: "radial-gradient(circle at 35% 35%, #3a4660 0%, #0b0d12 60%)" }} />
          {/* Écran : la capture entière */}
          <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: screenR, overflow: "hidden", background: "#000" }}>
            {children}
            {/* Reflet très léger */}
            <div style={{ position: "absolute", inset: 0, pointerEvents: "none",
              background: `linear-gradient(115deg, ${glare} 0%, rgba(255,255,255,0) 38%, rgba(255,255,255,0) 100%)` }} />
          </div>
        </div>
      </div>
    </div>
  );
};
