const isDevelopment = process.env.NODE_ENV === "development";

/**
 * Content-Security-Policy statique (ADR 010 §6). Pas de nonce : il forcerait le rendu dynamique de toutes les pages.
 * - `script-src 'unsafe-inline'` : script de démarrage du thème (`ThemeBootScript`) et scripts d'hydratation de Next.js ;
 *   `'unsafe-eval'` en développement seulement (React Refresh).
 * - `img-src https:` voulu : l'aperçu d'un e-mail (iframe `srcdoc` sandboxée, sans script) affiche les images externes.
 * - `frame-ancestors 'none'` (+ X-Frame-Options DENY) : aucune page, quiz compris, n'est intégrable en iframe ailleurs (V1).
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  ...(isDevelopment ? [] : ["upgrade-insecure-requests"]),
].join("; ");

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
];

const nextConfig = {
  // Image Docker (ADR 010 §1) : serveur Node autonome (`node server.js`), sans node_modules complet.
  output: "standalone",
  poweredByHeader: false,
  // React Email et Resend s'exécutent côté Node (react-dom/server) : exclus du bundle des composants serveur (ADR 008 §9).
  serverExternalPackages: ["@react-email/components", "@react-email/render", "resend"],
  // reactCompiler : décision à l'initialisation (ADR 002, D10) — à activer seulement si le build et les tests passent.
  // removeConsole volontairement absent : les console.error des Server Actions doivent rester visibles en production.
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Page de désinscription (ADR 008 §11) : jamais mise en cache ni indexée, aucun référent transmis
      {
        source: "/desinscription/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
    ];
  },
};

export default nextConfig;
