"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AUTOPLAY_MS, nextIndex, prevIndex, swipeDir, type HeroCard } from "@/lib/hero";

const TICK = 250;

/** Carrousel d'accueil en fondu : l'image reste en place, zoome lentement, puis s'efface pendant que la suivante apparaît.
 *  L'image est toujours entière : le zoom part d'une taille réduite et s'arrête à la largeur de la carte.
 *  Seules l'image visible et la suivante sont chargées. En pause au toucher ; sans animation si l'utilisateur le demande. */
export function HeroCarousel({ cards }: { cards: HeroCard[] }) {
  const n = cards.length;
  const [{ index, prev }, setPos] = useState<{ index: number; prev: number }>({ index: 0, prev: -1 });
  const [seen, setSeen] = useState<Set<number>>(() => new Set([0]));
  const paused = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);

  const go = useCallback((pick: (i: number) => number) =>
    setPos((p) => { const i = pick(p.index); return i === p.index ? p : { index: i, prev: p.index }; }), []);

  // Précharge la diapositive suivante.
  useEffect(() => {
    setSeen((s) => (s.has(index) && s.has(nextIndex(index, n)) ? s : new Set(s).add(index).add(nextIndex(index, n))));
  }, [index, n]);

  // Défilement automatique : le compteur repart à chaque changement et s'arrête pendant une pause.
  useEffect(() => {
    if (n < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let elapsed = 0;
    const t = window.setInterval(() => {
      if (paused.current || document.hidden) return;
      elapsed += TICK;
      if (elapsed >= AUTOPLAY_MS) { elapsed = 0; go((i) => nextIndex(i, n)); }
    }, TICK);
    return () => window.clearInterval(t);
  }, [index, n, go]);

  const release = () => { paused.current = false; };

  return (
    <section className="wc" aria-roledescription="carrousel" aria-label="Studios DoneStudio">
      <div className="wc-stage"
        onTouchStart={(e) => { paused.current = true; start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={(e) => {
          release(); const s = start.current; start.current = null; if (!s) return;
          const d = swipeDir(e.changedTouches[0].clientX - s.x, e.changedTouches[0].clientY - s.y);
          if (d) go((i) => (d > 0 ? nextIndex(i, n) : prevIndex(i, n)));
        }}
        onTouchCancel={() => { release(); start.current = null; }}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") paused.current = true; }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") release(); }}>
        {cards.map((c, i) => seen.has(i) && (
          <article key={c.id} className={`wc-slide${i === index ? " is-on" : i === prev ? " is-prev" : ""}`} inert={i !== index}
            role="group" aria-roledescription="diapositive" aria-label={`${i + 1} sur ${n} : ${c.title}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="wc-back" src={c.backdrop} alt="" width={64} height={36} decoding="async" />
            <div className="wc-frame">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="wc-img" src={c.image} alt="" width={c.width} height={c.height}
                fetchPriority={i === 0 ? "high" : "auto"} decoding="async" draggable={false} />
            </div>
            <div className="wc-body">
              <h2>{c.title}</h2>
              <p>{c.text}</p>
              <div className="wc-actions">
                {c.primary.available
                  ? <Link className="wc-btn solid" href={c.primary.href} aria-label={`${c.primary.label} : ${c.title}`}>{c.primary.label}</Link>
                  : <Link className="wc-btn soon" href={c.primary.href} aria-label={`${c.title} : bientôt disponible`}>Bientôt</Link>}
                {c.secondary.map((b) => <Link key={b.label} className="wc-btn ghost" href={b.href}>{b.label}</Link>)}
              </div>
            </div>
          </article>
        ))}
      </div>
      <div className="wc-nav">
        <p className="wc-label">Explorez les studios</p>
        {n > 1 && (
          <div className="wc-arrows">
            <button type="button" className="wc-arrow" aria-label="Image précédente" onClick={() => go((i) => prevIndex(i, n))}>‹</button>
            <span className="wc-count">{index + 1} / {n}</span>
            <button type="button" className="wc-arrow" aria-label="Image suivante" onClick={() => go((i) => nextIndex(i, n))}>›</button>
          </div>
        )}
      </div>
    </section>
  );
}
