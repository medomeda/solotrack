---
name: prisma-patterns
description: Patterns Prisma obligatoires (client singleton, transactions, gestion d'erreurs DB)
---

# Prisma Patterns

## Client singleton (obligatoire — jamais `new PrismaClient()` ailleurs)
```ts
// src/lib/db.ts
import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const db = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;
```

## Transactions pour toute opération multi-tables
```ts
await db.$transaction(async (tx) => {
  const invoice = await tx.invoice.create({ data: invoiceData });
  await tx.invoiceLine.createMany({ data: lines.map(l => ({ ...l, invoiceId: invoice.id })) });
  return invoice;
});
```

## Gestion des erreurs Prisma connues
```ts
import { Prisma } from '@prisma/client';

try {
  await db.user.create({ data: { email } });
} catch (e) {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    return { success: false, error: 'Cet email est déjà utilisé', code: 'DUPLICATE' };
  }
  throw e;
}
```

## Règles
- Toujours des `select`/`include` explicites — jamais retourner un modèle Prisma complet (mots de passe, tokens) tel quel au client
- Soft-delete (`deletedAt: DateTime?`) par défaut pour toute entité visible par l'utilisateur final ; hard-delete uniquement si validé par un ADR de l'agent `architect`
- Index sur toute colonne utilisée dans un `where` fréquent (`@@index`)
