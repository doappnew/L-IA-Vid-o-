import React from "react";

// Cadre de smartphone : l'interface réelle est affichée telle quelle, jamais redessinée.
// `shadow` vient de frameStyle() : ombre + contour adaptés à la luminosité du fond.
export const PhoneFrame: React.FC<{ children: React.ReactNode; height: number; shadow?: string }> = ({
  children,
  height,
  shadow = "0 40px 120px rgba(0,0,0,.55)",
}) => {
  const width = height * 0.49;
  return (
    <div
      style={{
        width,
        height,
        borderRadius: height * 0.07,
        background: "#05070d",
        padding: height * 0.012,
        boxShadow: `${shadow}, inset 0 0 0 3px #2a2f3d`,
        position: "relative",
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: height * 0.06,
          overflow: "hidden",
          position: "relative",
          background: "#000",
        }}
      >
        {children}
        <div
          style={{
            position: "absolute",
            top: height * 0.014,
            left: "50%",
            transform: "translateX(-50%)",
            width: width * 0.28,
            height: height * 0.025,
            borderRadius: 999,
            background: "#05070d",
          }}
        />
      </div>
    </div>
  );
};
