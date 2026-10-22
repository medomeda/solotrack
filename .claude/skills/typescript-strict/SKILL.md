---
name: typescript-strict
description: Règles de typage strict TypeScript à appliquer automatiquement à tout code généré
---

# TypeScript Strict

## Toujours
- `strict: true` dans `tsconfig.json`, jamais désactivé localement avec `// @ts-ignore` sans justification en commentaire
- Typer explicitement les retours de fonction publique/exportée
- Utiliser `unknown` plutôt que `any` pour les données externes (réponses API, JSON.parse)
- Narrowing explicite via `if`/`switch` sur les unions discriminées, jamais de cast `as` pour contourner une erreur de type

## Interdit
- `any` explicite (sauf déclaration de types tiers non typés, en dernier recours et commenté)
- `as unknown as X` (double cast) — signe qu'un type est mal modélisé, à corriger à la source
- `@ts-ignore` sans commentaire expliquant pourquoi c'est nécessaire et temporaire

## Pattern : union discriminée pour les résultats
```ts
type Result<T> = { success: true; data: T } | { success: false; error: string };

function handle(result: Result<Invoice>) {
  if (result.success) {
    console.log(result.data); // typé Invoice, pas besoin de cast
  } else {
    console.error(result.error); // typé string
  }
}
```
