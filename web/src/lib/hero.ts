import { studioOf, openTo, type StudioId } from "./studios";

/** Diapositives du carrousel d'accueil. */
export type HeroSlide = {
  id: string; title: string; text: string;
  image: string | null;           // /hero/*.webp (dégradé de secours si absente ou introuvable)
  /** Image avec titre déjà incrusté : le texte reste lisible par les lecteurs d'écran mais n'est pas superposé. */
  banner?: boolean;
  cta: { label: string; href: string; available: boolean };
  videos?: { id: string; url: string; name: string }[]; // diapositive « Vos dernières vidéos »
};

export const HERO_SIZE = { width: 1200, height: 675, maxBytes: 150 * 1024 } as const;
export const AUTOPLAY_MS = 4000;

/** Images incrustées de leur propre titre (bannières fournies). */
const BANNERS = new Set(["intro", "demo", "creator"]);

/** Diapositive de présentation générale, en tête. */
export const INTRO_SLIDE: HeroSlide = {
  id: "intro", title: "DoneStudio-AI", text: "Votre studio vidéo tout-en-un : créez, montez et partagez vos vidéos avec l'IA.",
  image: "/hero/intro.webp", banner: true,
  cta: { label: "Découvrir les studios", href: "/studios", available: true },
};

const TEXTS: { studio: StudioId; title: string; text: string; cta: string }[] = [
  { studio: "demo", title: "Démonstration d'application", text: "Vos captures d'écran deviennent une vidéo de présentation, avec voix off et sous-titres.", cta: "Créer une démo" },
  { studio: "product_ad", title: "Publicité produit", text: "Des photos de votre produit, un scénario, une narration et des textes animés.", cta: "Créer une pub" },
  { studio: "app_ad", title: "Publicité application", text: "Une vidéo courte avec une accroche forte et un appel à l'action.", cta: "Créer une pub" },
  { studio: "birthday", title: "Anniversaire", text: "Photos, vidéos, prénom et message en musique pour une surprise réussie.", cta: "Créer un montage" },
  { studio: "music_clip", title: "Clip musical", text: "Un montage calé sur le rythme de votre musique.", cta: "Créer un clip" },
  { studio: "creator", title: "Vidéo créateur", text: "Changez l'arrière-plan de votre vidéo en gardant votre voix d'origine.", cta: "Créer une vidéo" },
];

/** Diapositives : le bouton mène au studio, ou affiche « Bientôt » s'il n'est pas ouvert à cette personne. */
export const slidesFor = (isAdmin: boolean): HeroSlide[] => [INTRO_SLIDE, ...TEXTS.map((t): HeroSlide => {
  const available = openTo(studioOf(t.studio), isAdmin);
  return {
    id: t.studio, title: t.title, text: t.text, image: `/hero/${t.studio}.webp`, banner: BANNERS.has(t.studio),
    cta: available
      ? { label: t.cta, href: `/projects/new?studio=${t.studio}`, available: true }
      : { label: "Bientôt", href: `/studios#${t.studio}`, available: false },
  };
})];
export const DEFAULT_SLIDES: HeroSlide[] = slidesFor(false);

/** Si l'utilisateur a des vidéos terminées, « Vos dernières vidéos » passe en premier. */
export function buildSlides(videos: { id: string; url: string | null; name: string }[] = [], isAdmin = false): HeroSlide[] {
  const ready = videos.filter((v): v is { id: string; url: string; name: string } => Boolean(v.url)).slice(0, 3);
  const base = isAdmin ? slidesFor(true) : DEFAULT_SLIDES;
  if (!ready.length) return base;
  return [{
    id: "videos", title: "Vos dernières vidéos",
    text: ready.length > 1 ? `${ready.length} vidéos prêtes à regarder et à partager.` : "Votre vidéo est prête à regarder et à partager.",
    image: null, videos: ready,
    cta: { label: "Voir mes vidéos", href: "/videos", available: true },
  }, ...base];
}

/** Diapositive suivante, avec retour au début. */
export const nextIndex = (i: number, n: number) => (n <= 0 ? 0 : (i + 1) % n);
