import Link from "next/link";

export default function Home() {
  return (
    <>
      <div className="nav"><span className="logo">Demo<b>Studio</b> AI</span>
        <Link className="btn ghost" href="/login">Connexion</Link></div>
      <main className="wrap hero">
        <h1>Votre vidéo de démonstration, sans savoir monter.</h1>
        <p className="mut">Décrivez votre application, importez vos captures d'écran et enregistrements :
          DemoStudio AI prépare le scénario, la voix et le montage.</p>
        <Link className="btn" href="/login">Commencer gratuitement</Link>
      </main>
    </>
  );
}
