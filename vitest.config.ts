import { defineConfig } from "vitest/config";

import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      // Même alias que tsconfig.json : les tests importent via "@/..." comme le reste du code.
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    // Garde-fou : force DATABASE_URL = base de test (et refuse toute autre) avant tout import de `@/lib/db`.
    setupFiles: ["./src/test/setup.ts"],
    // Fichiers en série : tous les tests d'intégration partagent la même base `blm_test` et son pool de
    // connexions. Chaque test utilise des identifiants uniques, mais la série évite les interférences
    // (verrous, nettoyage, comptage final) et rend les échecs reproductibles. Coût négligeable (peu de fichiers).
    fileParallelism: false,
  },
});
