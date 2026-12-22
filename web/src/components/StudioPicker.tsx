import { STUDIOS, DEFAULT_STUDIO, SOON_LABEL, openTo, type StudioId } from "@/lib/studios";

/** Choix du studio : les studios non ouverts à cette personne sont affichés mais désactivés (« Bientôt disponible »). */
export function StudioPicker({ name = "studio", isAdmin = false, open: opened = [], value, onChange }: {
  name?: string; isAdmin?: boolean; open?: readonly string[]; value?: StudioId; onChange?: (id: StudioId) => void;
}) {
  return (
    <fieldset className="studios" style={{ border: 0, padding: 0, margin: "0 0 8px", display: "grid", gap: 8 }}>
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>Studio</legend>
      {STUDIOS.map((s) => {
        const open = openTo(s, isAdmin, opened);
        return (
          <label key={s.id} className="card" aria-disabled={!open}
            style={{ display: "flex", gap: 10, alignItems: "flex-start", margin: 0, cursor: open ? "pointer" : "not-allowed", opacity: open ? 1 : 0.55 }}>
            <input type="radio" name={name} value={s.id} disabled={!open} style={{ marginTop: 4 }}
              {...(onChange ? { checked: (value ?? DEFAULT_STUDIO) === s.id, onChange: () => onChange(s.id) } : { defaultChecked: s.id === DEFAULT_STUDIO })} />
            <span>
              <strong>{s.label}</strong>{!open && <span className="badge" style={{ marginLeft: 8 }}>{SOON_LABEL}</span>}
              {open && s.adminOnly && !opened.includes(s.id) && <span className="badge" style={{ marginLeft: 8 }}>Administrateurs</span>}
              <br /><span className="mut">{s.description}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
