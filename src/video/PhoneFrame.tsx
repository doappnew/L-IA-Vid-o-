import React from "react";

// Cadre de smartphone aux proportions RÉELLES de la capture : l'interface est affichée
// entière, jamais rognée ni redessinée. `shadow` vient de frameStyle() (ombre + contour selon le fond).
export const PhoneFrame: React.FC<{ children: React.ReactNode; width: number; height: number; bezel: number; shadow?: string }> = ({
  children, width, height, bezel, shadow = "0 40px 120px rgba(0,0,0,.55)",
}) => {
  const radius = Math.min(width, height) * 0.09;
  return (
    <div style={{
      width, height, flex: "none", borderRadius: radius, background: "#05070d", padding: bezel,
      boxShadow: `${shadow}, inset 0 0 0 3px #2a2f3d`, position: "relative", boxSizing: "border-box",
    }}>
      <div style={{ width: "100%", height: "100%", borderRadius: Math.max(4, radius - bezel), overflow: "hidden", position: "relative", background: "#000" }}>
        {children}
      </div>
    </div>
  );
};
