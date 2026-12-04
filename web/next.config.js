/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
    ],
  },
  // NB : ne PAS déclarer NEXTAUTH_URL dans `env` — Next.js remplacerait
  // process.env.NEXTAUTH_URL par sa valeur AU MOMENT DU BUILD dans tout le code
  // serveur (middleware, lib/csrf.ts, lib/auth.ts). L'image Docker comparerait
  // alors l'en-tête Origin à l'URL du build au lieu de celle de l'exécution
  // (https://localhost derrière Caddy) → 403 sur toutes les mutations.
  // Aucun composant client n'utilise cette variable.
  typescript: {
    // Type-check strict en CI : les erreurs de types doivent faire échouer le build
    ignoreBuildErrors: false,
  },
  eslint: {
    // Le lint est un job dédié du pipeline (npx next lint --max-warnings 0)
    ignoreDuringBuilds: true,
    // Tout le projet (par défaut : seulement app/ components/ lib/ pages/ src/,
    // donc ni middleware.ts, ni prisma/, ni les tests n'étaient analysés)
    dirs: ['.'],
  },
  async headers() {
    return [
      {
        // En-têtes de sécurité sur toutes les routes (pages + API)
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
      {
        // Les réponses API ne doivent jamais être mises en cache par un proxy
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
      {
        // Assets immuables : cache agressif côté navigateur
        source: '/_next/static/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;