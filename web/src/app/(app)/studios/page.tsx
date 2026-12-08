import { StudioGrid } from "@/components/shell/StudioGrid";

export const metadata = { title: "Studios · DoneStudio-AI" };

export default function Studios() {
  return (
    <main className="page">
      <h1>Studios</h1>
      <p className="mut">Choisissez le type de vidéo à créer.</p>
      <StudioGrid />
    </main>
  );
}
