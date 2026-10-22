---
name: drizzle-patterns
description: Patterns Drizzle ORM obligatoires (client singleton, requêtes scopées au workspace, transactions, upsert, erreurs DB)
---

# Drizzle Patterns

Stack actée par `docs/adr/001-stack-auth-donnees.md` : Drizzle ORM + PostgreSQL (pilote `pg`).
Schéma dans `src/db/schema/`, migrations générées dans `drizzle/`.

## Client singleton (obligatoire — jamais de `new Pool()` ailleurs)
```ts
// src/lib/db.ts
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '@/db/schema';

const globalForDb = globalThis as unknown as { pool?: Pool };

const pool = globalForDb.pool ?? new Pool({ connectionString: process.env.DATABASE_URL });
if (process.env.NODE_ENV !== 'production') globalForDb.pool = pool;

export const db = drizzle(pool, { schema });
```

## Requêtes scopées au workspace (obligatoire — voir `security.md` §2)
```ts
import { and, eq } from 'drizzle-orm';

// select explicite + filtre workspaceId dans la requête elle-même
const [contact] = await db
  .select({ id: contacts.id, email: contacts.email })
  .from(contacts)
  .where(and(eq(contacts.id, contactId), eq(contacts.workspaceId, ctx.workspaceId)))
  .limit(1);
```
Pour une mise à jour ou une suppression : même `where(and(eq(id), eq(workspaceId)))`, jamais `eq(id)` seul.

## Transactions pour toute opération multi-tables
```ts
// Contact + Activité « création » : les deux ou aucun
await db.transaction(async (tx) => {
  const [contact] = await tx.insert(contacts).values({ ...data, workspaceId }).returning({ id: contacts.id });
  await tx.insert(interactions).values({ workspaceId, contactId: contact.id, type: 'contact_created' });
  return contact;
});
```

## Upsert par email (contrat `POST /api/contacts`, import CSV)
```ts
// Import : ignorer les doublons sans écraser le contact existant
await tx
  .insert(contacts)
  .values(rows)
  .onConflictDoNothing({ target: [contacts.workspaceId, contacts.email] })
  .returning({ id: contacts.id });
```
- Requiert un index unique composite `(workspaceId, email)` dans le schéma
- Import de masse : insérer par lots (ex. 500 lignes) pour alimenter la barre de progression et rester sous les limites de paramètres

## Gestion des erreurs DB connues
```ts
// Drizzle enveloppe l'erreur du pilote : le code Postgres est sur `cause` (ou sur l'erreur elle-même selon la version)
function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } };
  return (err.cause?.code ?? err.code) === '23505';
}

try {
  await db.insert(contacts).values(data);
} catch (e) {
  if (isUniqueViolation(e)) {
    return { success: false, error: 'Un contact avec cet email existe déjà', code: 'DUPLICATE' };
  }
  throw e;
}
```

## Règles
- Toujours un `select({ ... })` explicite — jamais `db.select().from(table)` complet renvoyé au client (tokens, champs internes)
- Requêtes brutes : uniquement via le template tag `sql` de Drizzle (paramétré), **aucune interpolation de chaîne**
- Identifiants : colonnes `uuid` (ADR 001) — jamais d'ID incrémental exposé
- Suppression : **définitive** pour les contacts en Phase 1 (le backlog exclut la corbeille) ; tout soft-delete (`deletedAt`) doit être justifié par un ADR
- Index sur toute colonne utilisée dans un `where` fréquent, et `workspaceId` en tête des index composites
- Le schéma ne se modifie qu'après validation de l'agent `architect`, et la base ne s'altère que via `/migrate-db` — jamais `drizzle-kit push`
