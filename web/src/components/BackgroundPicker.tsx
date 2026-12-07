"use client";
import {
  accentColor, bestTextColor, contrast, cssBackground, frameStyle, isHex, minContrast, MIN_CONTRAST,
  type BackgroundT,
} from "@/lib/color";

export type CandidateView = BackgroundT & { id: string; label: string; source: string; light: boolean };

const MODES: Record<BackgroundT["mode"], string> = { solid: "Uni", gradient: "Dégradé", radial: "Halo (radial)" };
const SOURCES: Record<string, string> = { marque: "Marque", logo: "Logo", captures: "Captures", neutre: "Neutre" };

/** Fond tel que l'utilisateur le règle ; la couleur du texte est recalculée pour rester lisible. */
export function withReadableText(bg: BackgroundT): { bg: BackgroundT; error: string | null } {
  if (!bg.colors.every(isHex)) return { bg, error: "Couleur invalide." };
  if (bg.mode !== "solid" && bg.colors.length < 2) return { bg, error: "Un dégradé demande au moins 2 couleurs." };
  const cols = bg.mode === "solid" ? bg.colors.slice(0, 1) : bg.colors;
  if (minContrast(bg.textColor, cols) >= MIN_CONTRAST) return { bg, error: null };
  const best = bestTextColor(cols);
  return best
    ? { bg: { ...bg, textColor: best }, error: null }
    : { bg, error: "Aucun texte ne serait lisible sur ce fond (contraste < 4.5:1). Prenez des couleurs toutes claires ou toutes foncées." };
}

export function BackgroundPicker({ bg, candidates, brandPrimary, thumbUrl, sampleTitle, onChange, onRegenerate, regenBusy, canRegenerate, error }: {
  bg: BackgroundT; candidates: CandidateView[]; brandPrimary: string; thumbUrl: string | null; sampleTitle: string;
  onChange: (bg: BackgroundT) => void; onRegenerate: () => void; regenBusy: boolean; canRegenerate: boolean; error: string | null;
}) {
  const cols = bg.mode === "solid" ? bg.colors.slice(0, 1) : bg.colors;
  const valid = cols.every(isHex);
  const frame = valid ? frameStyle(cols) : null;
  const ratio = valid ? minContrast(bg.textColor, cols) : 0;
  const selected = candidates.find((c) => c.mode === bg.mode && c.colors.join() === bg.colors.join());

  const set = (patch: Partial<BackgroundT>) => onChange({ ...bg, ...patch, rationale: "Fond choisi par l'utilisateur." });
  const setColor = (i: number, v: string) => set({ colors: bg.colors.map((c, j) => (j === i ? v.toLowerCase() : c)) });
  const setMode = (mode: BackgroundT["mode"]) => {
    const colors = mode === "solid" ? bg.colors.slice(0, 1) : bg.colors.length >= 2 ? bg.colors : [bg.colors[0], bg.colors[0]];
    set({ mode, colors });
  };

  return (
    <div className="card">
      <h3 style={{ margin: "0 0 4px" }}>Fond de la vidéo</h3>
      <p className="mut" style={{ margin: 0 }}>Propre à cette vidéo, indépendant du thème du site.</p>

      {/* Aperçu immédiat : même mise en page que la vidéo (texte à gauche, téléphone à droite) */}
      <div className="bg-preview" style={{ background: valid ? cssBackground(bg) : "#888" }} aria-label="Aperçu du fond">
        <div className="bg-text" style={{ color: bg.textColor }}>
          <div className="bg-accent" style={{ background: valid ? accentColor(brandPrimary, { colors: cols, textColor: bg.textColor }) : bg.textColor }} />
          <div className="bg-title">{sampleTitle}</div>
          <div className="bg-cap">Texte lisible ({ratio.toFixed(1)}:1)</div>
        </div>
        <div className="bg-phone" style={{ boxShadow: frame ? `${frame.shadow}, inset 0 0 0 2px #2a2f3d` : undefined }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {thumbUrl ? <img src={thumbUrl} alt="" /> : <div style={{ width: "100%", height: "100%", background: "#222" }} />}
        </div>
      </div>
      {bg.rationale && <p className="mut" style={{ marginTop: 8 }}>« {bg.rationale} »</p>}
      {error && <p className="err">{error}</p>}

      {candidates.length > 0 && (
        <>
          <label>Fonds proposés (tirés de vos captures et de votre marque)</label>
          <div className="swatches">
            {candidates.map((c) => (
              <button key={c.id} type="button" title={`${c.label} — ${SOURCES[c.source] ?? c.source}`}
                aria-label={c.label} aria-pressed={selected?.id === c.id}
                className={`swatch${selected?.id === c.id ? " on" : ""}`}
                style={{ background: cssBackground(c), color: c.textColor }}
                onClick={() => onChange({ mode: c.mode, colors: c.colors, angle: c.angle, textColor: c.textColor, rationale: `${c.label} (choisi par vous).` })}>
                Aa
              </button>
            ))}
          </div>
          {selected && <p className="mut" style={{ marginTop: 6 }}>{selected.label} · {SOURCES[selected.source] ?? selected.source}</p>}
        </>
      )}

      <button className="btn ghost" type="button" style={{ marginTop: 12 }} disabled={!canRegenerate || regenBusy} onClick={onRegenerate}>
        {regenBusy ? "Le Directeur artistique choisit…" : "↻ Regénérer le fond"}
      </button>

      <details style={{ marginTop: 12 }}>
        <summary style={{ cursor: "pointer", fontWeight: 600 }}>Choix libre</summary>
        <label>Type de fond</label>
        <select value={bg.mode} onChange={(e) => setMode(e.target.value as BackgroundT["mode"])}>
          {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label>Couleurs</label>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {(bg.mode === "solid" ? bg.colors.slice(0, 1) : bg.colors).map((c, i) => (
            <span key={i} style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <input type="color" aria-label={`Couleur ${i + 1}`} value={isHex(c) ? c : "#000000"} onChange={(e) => setColor(i, e.target.value)}
                style={{ width: 52, height: 44, padding: 2 }} />
              {bg.mode !== "solid" && bg.colors.length > 2 &&
                <button type="button" className="btn ghost" aria-label="Retirer" onClick={() => set({ colors: bg.colors.filter((_, j) => j !== i) })}>✕</button>}
            </span>
          ))}
          {bg.mode !== "solid" && bg.colors.length < 3 &&
            <button type="button" className="btn ghost" onClick={() => set({ colors: [...bg.colors, bg.colors[bg.colors.length - 1]] })}>+ couleur</button>}
        </div>
        {bg.mode === "gradient" && (
          <>
            <label>Angle : {bg.angle}°</label>
            <input type="range" min={0} max={360} step={5} value={bg.angle} onChange={(e) => set({ angle: Number(e.target.value) })} style={{ padding: 0 }} />
          </>
        )}
        <p className="mut">
          Texte : {bg.textColor === "#ffffff" ? "blanc" : "presque noir"} (calculé automatiquement, contraste minimal {MIN_CONTRAST}:1
          {valid && bg.colors.length > 1 ? `, ${cols.map((c) => contrast(bg.textColor, c).toFixed(1)).join(" / ")}` : ""}).
        </p>
      </details>
    </div>
  );
}
