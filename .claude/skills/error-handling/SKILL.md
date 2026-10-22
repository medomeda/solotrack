---
name: error-handling
description: Result type unifié, logs structurés, Error Boundaries — gestion d'erreurs cohérente partout
---

# Error Handling

## Le type Result (voir aussi api-conventions.md)
Toute fonction pouvant échouer retourne un `Result<T>`, jamais un throw non capturé vers l'UI :
```ts
type Result<T> = { success: true; data: T } | { success: false; error: string; code?: string };
```

## Logs structurés (jamais de `console.log` brut en production)
```ts
function logError(context: string, error: unknown) {
  console.error(JSON.stringify({
    level: 'error',
    context,
    message: error instanceof Error ? error.message : String(error),
    timestamp: new Date().toISOString(),
  }));
}
```

## Error Boundary React (par groupe de routes protégées)
```tsx
// src/app/(dashboard)/error.tsx
'use client';

export default function DashboardError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="p-8 text-center">
      <p className="text-red-500">Une erreur est survenue.</p>
      <button onClick={reset} className="mt-4 underline">Réessayer</button>
    </div>
  );
}
```

## Règles
- Ne jamais afficher le message d'erreur technique brut à l'utilisateur — toujours un message métier clair
- Toute erreur inattendue (code `INTERNAL`) doit être loguée avec son contexte avant d'être retournée
- Un formulaire qui échoue doit permettre de réessayer sans perdre les données déjà saisies
