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
  // reactCompiler : décision à l'initialisation (ADR 002, D10) — à activer seulement si le build et les tests passent.
  // removeConsole volontairement absent : les console.error des Server Actions doivent rester visibles en production.
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
