"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AUTOPLAY_MS, nextIndex, type HeroSlide } from "@/lib/hero";

/** Carrousel d'accueil : défilement doux toutes les 4 s, glissement au doigt, points, pause au toucher, boucle.
 *  Aucun défilement automatique si l'utilisateur a demandé moins d'animations. */
export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [missing, setMissing] = useState<Record<string, boolean>>({});
  const firstImage = slides.findIndex((s) => s.image); // seule image chargée tout de suite
  const paused = useRef(false);
  const resumeAt = useRef(0);

  const goTo = (i: number, smooth = true) => {
    const el = track.current; if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: smooth ? "smooth" : "auto" });
  };

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches || slides.length < 2) return;
    const t = window.setInterval(() => {
      const el = track.current;
      if (!el || paused.current || Date.now() < resumeAt.current || document.hidden) return;
      const cur = Math.round(el.scrollLeft / el.clientWidth);
      goTo(nextIndex(cur, slides.length));
    }, AUTOPLAY_MS);
    return () => window.clearInterval(t);
  }, [slides.length]);

  const hold = () => { paused.current = true; };
  const release = () => { paused.current = false; resumeAt.current = Date.now() + AUTOPLAY_MS; };

  return (
    <section className="hero-carousel" aria-roledescription="carrousel" aria-label="Découvrir DoneStudio"
      onPointerDown={hold} onPointerUp={release} onPointerCancel={release} onTouchStart={hold} onTouchEnd={release}
      onMouseEnter={hold} onMouseLeave={release} onFocus={hold} onBlur={release}>
      <div className="hero-track" ref={track}
        onScroll={(e) => { const el = e.currentTarget; setIndex(Math.round(el.scrollLeft / el.clientWidth)); }}>
        {slides.map((s, i) => (
          <div key={s.id} className={`hero-slide hs-${s.id}${s.banner && s.image && !missing[s.id] ? " banner" : ""}`} role="group" aria-roledescription="diapositive" aria-label={`${i + 1} sur ${slides.length} : ${s.title}`}>
            {s.image && !missing[s.id] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="hero-img" src={s.image} alt="" width={1200} height={675}
                loading={i === firstImage ? "eager" : "lazy"} fetchPriority={i === firstImage ? "high" : "auto"} decoding="async"
                onError={() => setMissing((m) => ({ ...m, [s.id]: true }))} />
            )}
            {s.videos && (
              <div className="hero-thumbs">
                {s.videos.map((v) => <video key={v.id} src={`${v.url}#t=0.5`} muted playsInline preload="metadata" aria-label={v.name} />)}
              </div>
            )}
            <div className="hero-shade" />
            <div className="hero-text">
              <h2>{s.title}</h2>
              <p>{s.text}</p>
              <Link href={s.cta.href} className={`pill ${s.cta.available ? "go" : "soon"}`} tabIndex={i === index ? 0 : -1}>{s.cta.label}</Link>
            </div>
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <div className="hero-dots">
          {slides.map((s, i) => (
            <button key={s.id} type="button" className="hero-dot" aria-label={`Diapositive ${i + 1} : ${s.title}`}
              aria-current={i === index ? "true" : undefined} onClick={() => { goTo(i); release(); }}><span /></button>
          ))}
        </div>
      )}
    </section>
  );
}
