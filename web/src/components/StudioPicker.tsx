import { STUDIOS, DEFAULT_STUDIO, SOON_LABEL } from "@/lib/studios";

/** Choix du studio : les studios pas encore prêts sont affichés mais désactivés. */
export function StudioPicker({ name = "studio" }: { name?: string }) {
  return (
    <fieldset className="studios" style={{ border: 0, padding: 0, margin: "0 0 8px", display: "grid", gap: 8 }}>
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>Studio</legend>
      {STUDIOS.map((s) => (
        <label key={s.id} className="card" aria-disabled={!s.available}
          style={{ display: "flex", gap: 10, alignItems: "flex-start", margin: 0, cursor: s.available ? "pointer" : "not-allowed", opacity: s.available ? 1 : 0.55 }}>
          <input type="radio" name={name} value={s.id} defaultChecked={s.id === DEFAULT_STUDIO} disabled={!s.available} style={{ marginTop: 4 }} />
          <span>
            <strong>{s.label}</strong>{!s.available && <span className="badge" style={{ marginLeft: 8 }}>{SOON_LABEL}</span>}
            <br /><span className="mut">{s.description}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
