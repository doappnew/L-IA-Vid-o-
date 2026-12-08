import { studioOf, type StudioId } from "./studios";

/** Diapositives du carrousel d'accueil. */
export type HeroSlide = {
  id: string; title: string; text: string;
  image: string | null;           // /hero/*.webp (dégradé de secours si absente ou introuvable)
  cta: { label: string; href: string; available: boolean };
  videos?: { id: string; url: string; name: string }[]; // diapositive « Vos dernières vidéos »
};

export const HERO_SIZE = { width: 1200, height: 675, maxBytes: 150 * 1024 } as const;
export const AUTOPLAY_MS = 4000;

const TEXTS: { studio: StudioId; title: string; text: string; cta: string }[] = [
  { studio: "demo", title: "Démonstration d'application", text: "Vos captures d'écran deviennent une vidéo de présentation, avec voix off et sous-titres.", cta: "Créer une démo" },
  { studio: "product_ad", title: "Publicité produit", text: "Des photos de votre produit, un scénario, une narration et des textes animés.", cta: "Créer une pub" },
  { studio: "app_ad", title: "Publicité application", text: "Une vidéo courte avec une accroche forte et un appel à l'action.", cta: "Créer une pub" },
  { studio: "birthday", title: "Anniversaire", text: "Photos, vidéos, prénom et message en musique pour une surprise réussie.", cta: "Créer un montage" },
  { studio: "music_clip", title: "Clip musical", text: "Un montage calé sur le rythme de votre musique.", cta: "Créer un clip" },
  { studio: "creator", title: "Vidéo créateur", text: "Changez l'arrière-plan de votre vidéo en gardant votre voix d'origine.", cta: "Créer une vidéo" },
];

/** Diapositives par défaut : le bouton mène au studio, ou affiche « Bientôt » s'il n'est pas prêt. */
export const DEFAULT_SLIDES: HeroSlide[] = TEXTS.map((t) => {
  const available = studioOf(t.studio).available;
  return {
    id: t.studio, title: t.title, text: t.text, image: `/hero/${t.studio}.webp`,
    cta: available
      ? { label: t.cta, href: `/projects/new?studio=${t.studio}`, available: true }
      : { label: "Bientôt", href: `/studios#${t.studio}`, available: false },
  };
});

/** Si l'utilisateur a des vidéos terminées, « Vos dernières vidéos » passe en premier. */
export function buildSlides(videos: { id: string; url: string | null; name: string }[] = []): HeroSlide[] {
  const ready = videos.filter((v): v is { id: string; url: string; name: string } => Boolean(v.url)).slice(0, 3);
  if (!ready.length) return DEFAULT_SLIDES;
  return [{
    id: "videos", title: "Vos dernières vidéos",
    text: ready.length > 1 ? `${ready.length} vidéos prêtes à regarder et à partager.` : "Votre vidéo est prête à regarder et à partager.",
    image: null, videos: ready,
    cta: { label: "Voir mes vidéos", href: "/videos", available: true },
  }, ...DEFAULT_SLIDES];
}

/** Diapositive suivante, avec retour au début. */
export const nextIndex = (i: number, n: number) => (n <= 0 ? 0 : (i + 1) % n);
