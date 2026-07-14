export default function Home() {
  return (
    <main style={{ padding: "2rem", maxWidth: 720, margin: "0 auto" }}>
      <h1 style={{ color: "#1F4E79" }}>Sécu-ERP Dashboard</h1>
      <p>
        Environnement technique initialisé avec succès. Cette page confirme
        que l&apos;application Next.js est fonctionnelle.
      </p>
      <p>
        Prochaine étape : connexion à la base PostgreSQL et affichage des
        indicateurs de sécurité en temps réel.
      </p>
      <p>
        <a href="/dashboard">Aller à la vue d&apos;ensemble du tableau de bord →</a>
      </p>
      <p>
        <a href="/api/health">Vérifier l&apos;état de l&apos;API (/api/health) →</a>
      </p>
    </main>
  );
}
