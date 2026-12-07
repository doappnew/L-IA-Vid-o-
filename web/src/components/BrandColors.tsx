"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { isHex } from "@/lib/color";

/** Couleurs de marque facultatives : prioritaires pour le fond des vidéos. */
export function BrandColors({ projectId, primary, secondary }: { projectId: string; primary: string | null; secondary: string | null }) {
  const router = useRouter();
  const [on, setOn] = useState(Boolean(primary));
  const [p, setP] = useState(primary ?? "#6c5ce7");
  const [s, setS] = useState(secondary ?? "");
  const [msg, setMsg] = useState<{ type: "err" | "ok"; text: string } | null>(null);

  async function save() {
    const values = on ? { brand_primary: p.toLowerCase(), brand_secondary: s ? s.toLowerCase() : null } : { brand_primary: null, brand_secondary: null };
    if (on && (!isHex(p) || (s && !isHex(s)))) { setMsg({ type: "err", text: "Couleur invalide (format #RRGGBB)." }); return; }
    const { error } = await supabaseBrowser().from("projects").update(values).eq("id", projectId);
    setMsg(error ? { type: "err", text: error.message } : { type: "ok", text: "Couleurs enregistrées. Elles seront prioritaires au prochain choix de fond." });
    router.refresh();
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Couleurs de marque</h2>
      <label className="check"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> J'ai des couleurs de marque</label>
      {on && (
        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          <span>Principale <input type="color" value={isHex(p) ? p : "#000000"} onChange={(e) => setP(e.target.value)} style={{ width: 52, height: 44, padding: 2, verticalAlign: "middle" }} /></span>
          <span>Secondaire <input type="color" value={isHex(s) ? s : "#000000"} onChange={(e) => setS(e.target.value)} style={{ width: 52, height: 44, padding: 2, verticalAlign: "middle" }} /></span>
          {s && <button type="button" className="btn ghost" onClick={() => setS("")}>Sans secondaire</button>}
        </div>
      )}
      <button className="btn ghost" type="button" style={{ marginTop: 12 }} onClick={save}>Enregistrer</button>
      {msg && <p className={msg.type === "err" ? "err" : "okm"}>{msg.text}</p>}
    </div>
  );
}
