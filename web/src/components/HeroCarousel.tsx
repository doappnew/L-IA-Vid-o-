"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AUTOPLAY_MS, nextIndex, prevIndex, type HeroCard } from "@/lib/hero";

/** Carrousel de bienvenue : une carte plein écran par studio, la suivante dépasse à droite.
 *  Défilement doux toutes les 6 s, en pause au toucher, désactivé si l'utilisateur demande moins d'animations.
 *  Seule la vidéo de la carte visible joue ; les autres ne sont chargées qu'une fois atteintes. */
export function HeroCarousel({ cards }: { cards: HeroCard[] }) {
  const track = useRef<HTMLDivElement>(null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const [index, setIndex] = useState(0);
  const [seen, setSeen] = useState<Set<number>>(() => new Set([0]));
  const [motion, setMotion] = useState(false); // vrai seulement côté navigateur et sans « moins d'animations »
  const [missing, setMissing] = useState<Record<string, boolean>>({});
  const paused = useRef(false);
  const resumeAt = useRef(0);

  const cardEls = () => Array.from(track.current?.children ?? []) as HTMLElement[];
  const goTo = useCallback((i: number, smooth = true) => {
    const el = track.current; const card = cardEls()[i]; if (!el || !card) return;
    el.scrollTo({ left: card.offsetLeft - el.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft || "0"), behavior: smooth ? "smooth" : "auto" });
  }, []);
  const current = () => {
    const el = track.current; if (!el) return 0;
    const pad = parseFloat(getComputedStyle(el).paddingLeft || "0");
    let best = 0, dist = Infinity;
    cardEls().forEach((c, i) => { const d = Math.abs(c.offsetLeft - el.offsetLeft - pad - el.scrollLeft); if (d < dist) { dist = d; best = i; } });
    return best;
  };

  // Autoplay toutes les 6 s (jamais avec prefers-reduced-motion).
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setMotion(!reduce.matches);
    sync(); reduce.addEventListener?.("change", sync);
    if (reduce.matches || cards.length < 2) return () => reduce.removeEventListener?.("change", sync);
    const t = window.setInterval(() => {
      if (!track.current || paused.current || Date.now() < resumeAt.current || document.hidden) return;
      goTo(nextIndex(current(), cards.length));
    }, AUTOPLAY_MS);
    return () => { window.clearInterval(t); reduce.removeEventListener?.("change", sync); };
  }, [cards.length, goTo]);

  // Seule la vidéo de la carte visible joue.
  useEffect(() => {
    videos.current.forEach((v, i) => {
      if (!v) return;
      if (i === index && motion) v.play().catch(() => { /* lecture refusée : l'image de repli reste */ });
      else v.pause();
    });
  }, [index, motion, seen]);

  const hold = () => { paused.current = true; };
  const release = () => { paused.current = false; resumeAt.current = Date.now() + AUTOPLAY_MS; };
  const step = (dir: 1 | -1) => { goTo(dir > 0 ? nextIndex(index, cards.length) : prevIndex(index, cards.length)); release(); };

  return (
    <section className="wc" aria-roledescription="carrousel" aria-label="Studios DoneStudio">
      <div className="wc-track" ref={track}
        onPointerDown={hold} onPointerUp={release} onPointerCancel={release} onTouchStart={hold} onTouchEnd={release}
        onMouseEnter={hold} onMouseLeave={release} onFocus={hold} onBlur={release}
        onScroll={() => { const i = current(); setIndex(i); setSeen((s) => (s.has(i) ? s : new Set(s).add(i))); }}>
        {cards.map((c, i) => (
          <article key={c.id} className={`wc-card wc-${c.id}`} role="group" aria-roledescription="carte" aria-label={`${i + 1} sur ${cards.length} : ${c.title}`}>
            {c.poster && !missing[c.id] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="wc-bg" src={c.poster} alt="" width={720} height={1280}
                loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} decoding="async"
                onError={() => setMissing((m) => ({ ...m, [c.id]: true }))} />
            )}
            {c.video && motion && seen.has(i) && (
              <video className="wc-bg" ref={(el) => { videos.current[i] = el; }} src={c.video} poster={c.poster ?? undefined}
                muted autoPlay={i === index} playsInline loop preload={i === index ? "auto" : "none"} aria-hidden="true" tabIndex={-1} />
            )}
            <div className="wc-shade" />
            <div className="wc-body">
              <h2>{c.title}</h2>
              <p>{c.text}</p>
              <div className="wc-actions">
                {c.primary.available
                  ? <Link className="wc-btn solid" href={c.primary.href} tabIndex={i === index ? 0 : -1} aria-label={`${c.primary.label} : ${c.title}`}>{c.primary.label}</Link>
                  : <Link className="wc-btn soon" href={c.primary.href} tabIndex={i === index ? 0 : -1} aria-label={`${c.title} : bientôt disponible`}>Bientôt</Link>}
                {c.secondary.map((b) => (
                  <Link key={b.label} className="wc-btn ghost" href={b.href} tabIndex={i === index ? 0 : -1}>{b.label}</Link>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>
      <div className="wc-nav">
        <p className="wc-label">Explorez les studios</p>
        {cards.length > 1 && (
          <div className="wc-arrows">
            <button type="button" className="wc-arrow" aria-label="Carte précédente" onClick={() => step(-1)}>‹</button>
            <button type="button" className="wc-arrow" aria-label="Carte suivante" onClick={() => step(1)}>›</button>
          </div>
        )}
      </div>
      {cards.length > 1 && (
        <div className="wc-dots">
          {cards.map((c, i) => (
            <button key={c.id} type="button" className="wc-dot" aria-label={`Carte ${i + 1} : ${c.title}`}
              aria-current={i === index ? "true" : undefined} onClick={() => { goTo(i); release(); }}><span /></button>
          ))}
        </div>
      )}
    </section>
  );
}
