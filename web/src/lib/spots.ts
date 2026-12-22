// Places prêtes à l'emploi dans les décors de la bibliothèque, mesurées sur chaque image (fractions du décor).
// x, y = point d'appui (pieds, bas du corps) ; h = hauteur de la personne telle qu'elle doit paraître à cet endroit.
import type { Spot } from "./placement.mjs";
const SIT = "Pour un résultat réaliste, filmez-vous assis de face, corps entier visible.";
const STAND: Spot = { label: "Debout, en pied", pose: "standing", x: 0.5, y: 0.94, h: 0.72 };
const BUST: Spot = { label: "Buste, au premier plan", pose: "bust", x: 0.5, y: 1, h: 0.8 };

const OWN: Record<string, Spot[]> = {
  "podcast-fauteuils": [
    { label: "Fauteuil de gauche", pose: "sitting", x: 0.3, y: 0.89, h: 0.5, note: SIT },
    { label: "Fauteuil de droite", pose: "sitting", x: 0.66, y: 0.89, h: 0.5, note: SIT },
  ],
  "plateau-tele": [{ label: "Dans le fauteuil", pose: "sitting", x: 0.495, y: 0.81, h: 0.36, note: SIT }],
  "salon-neon-rouge": [
    { label: "Canapé, à gauche", pose: "sitting", x: 0.375, y: 0.83, h: 0.37, note: SIT },
    { label: "Canapé, à droite", pose: "sitting", x: 0.625, y: 0.83, h: 0.37, note: SIT },
  ],
  "salon-clair": [{ label: "Dans le fauteuil", pose: "sitting", x: 0.815, y: 0.84, h: 0.39, note: SIT }],
  "studio-ambre": [{ label: "Derrière la console", pose: "standing", x: 0.5, y: 0.84, h: 0.62,
    front: [[[0.25, 0.61], [0.35, 0.6], [0.36, 0.52], [0.44, 0.52], [0.44, 0.44], [0.567, 0.44], [0.567, 0.52], [0.67, 0.52], [0.69, 0.6], [0.77, 0.61], [0.77, 0.65], [0.7, 0.68], [0.7, 0.86], [0.3, 0.86], [0.3, 0.68], [0.25, 0.65]]] }],
};
export const spotsFor = (decorId: string | null): Spot[] => [...((decorId && OWN[decorId]) || []), STAND, BUST];
