// Détourage rapide d'UNE image dans le navigateur, pour l'aperçu du placement seulement (MediaPipe, fichiers dans public/selfie).
// Aucune image ne quitte le téléphone ici. Le détourage final, plus précis, est fait pendant la création de la vidéo.
type Results = { segmentationMask: CanvasImageSource };
type Seg = { setOptions(o: object): void; onResults(f: (r: Results) => void): void; initialize(): Promise<void>; send(i: { image: HTMLCanvasElement }): Promise<void> };
let ready: Promise<Seg> | null = null, last: ((r: Results) => void) | null = null;

function load(): Promise<Seg> {
  return (ready ??= new Promise<Seg>((resolve, reject) => {
    const start = async () => {
      try {
        const C = (window as unknown as { SelfieSegmentation: new (o: object) => Seg }).SelfieSegmentation;
        const s = new C({ locateFile: (f: string) => `/selfie/${f}` });
        s.setOptions({ modelSelection: 0 }); s.onResults((r) => last?.(r)); await s.initialize(); resolve(s);
      } catch (e) { reject(e); }
    };
    const t = document.createElement("script"); t.src = "/selfie/selfie_segmentation.js"; t.onload = start; t.onerror = () => reject(new Error("script")); document.head.append(t);
  }).catch((e) => { ready = null; throw e; }));
}
/** Masque de la personne (transparence = personne), à la taille de l'image. */
export async function personMask(image: HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const s = await load(), out = document.createElement("canvas"); out.width = image.width; out.height = image.height;
  const got = new Promise<void>((resolve) => { last = (r) => { out.getContext("2d")!.drawImage(r.segmentationMask, 0, 0, out.width, out.height); resolve(); }; });
  await s.send({ image }); await got; last = null;
  // Contour resserré : le masque du modèle est très flou.
  const g = out.getContext("2d")!, d = g.getImageData(0, 0, out.width, out.height); for (let i = 3; i < d.data.length; i += 4) d.data[i] = Math.min(255, Math.max(0, (d.data[i] - 120) * 2.6)); g.putImageData(d, 0, 0);
  return out;
}
