export const metadata = {
  title: "Sécu-ERP Dashboard",
  description: "Tableau de bord de supervision sécurité pour ERP Cloud",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
