# Remplacement d'arrière-plan (studio « Vidéo créateur »)

```
fichier → décodage ffmpeg (rotation, couleurs, 24/25/30 i/s) → RVB 8 bits → float 0..1 par plans (1×3×H×W)
  → RVM resnet50 (états r1..r4 enchaînés, une image à la fois) → pha + fgr
  → zones fantômes tranchées → [option] objets tenus (U²-Net léger, carte séparée) → stabilisation des zones immobiles
  → sujet prémultiplié enregistré sans perte → cadrage (corps jamais coupé) → C = αF + (1−α)B → H.264 + son d'origine
  → titre et sous-titres (Remotion)
```

| Fichier | Rôle |
|---|---|
| `job.mjs` | traitement complet : décodage, composition, export, annulation, nettoyage, vues de contrôle |
| `rvm.mjs` | modèles, empreintes, états récurrents, contrôle des sorties |
| `compose.mjs` | calculs purs, testés |
| `follow.mjs` | suit dans la vidéo les objets cadrés par l'utilisateur (MobileSAM, `web/public/cadrage`) |
| `clean.mjs` | efface les traces de l'ancien décor : décor vide reconstitué puis soustrait des contours |
| `ancien.mjs` | ancien moteur, gardé en secours : variable `MATTING_ENGINE=ancien` |

Tests : `node scripts/test-compose.mjs` (calculs) puis `node scripts/test-matting.mjs` (vraies vidéos).

**Limites.** RVM est fait pour les personnes, pas pour tout objet. Les objets tenus sont souvent gardés, sans garantie ;
l'option « Chercher aussi les objets tenus en main » en récupère certains mais peut ramener un morceau de l'ancien décor.
Très peu de lumière ou un vêtement de la couleur du fond : contours moins précis. Au-dessus de 30 i/s, la vidéo est ramenée à 30 i/s.
Toutes les personnes visibles sont gardées, y compris les passants.

Traces : mesure sur une vidéo de synthèse au résultat connu (22–23/12/2026, contours en pixels par image) : ancien décor visible 679 → 232, corps perdu 943 → 802.
La suppression des traces est la meilleure quand la caméra est posée ; caméra mobile : seule la couleur des contours est corrigée.

Licences : MobileSAM Apache-2.0, RVM GPL-3.0, U²-Net Apache-2.0 (modèles téléchargés au moment du rendu, empreinte SHA-256 vérifiée).
