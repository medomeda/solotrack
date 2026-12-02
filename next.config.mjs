/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // TODO (épic 1.6) : Content-Security-Policy adaptée au projet (script de démarrage du thème, BetterAuth), voir .claude/rules/security.md §8
];

const nextConfig = {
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
