# API & Server Actions Conventions

## Format de retour unifié (Result Type)
Toute Server Action retourne ce type — jamais un throw brut vers le client :

```ts
type Result<T> =
  | { success: true; data: T }
  | { success: false; error: string; code?: ResultErrorCode; details?: { existingContactId?: string } };
```

Implémentation : `src/lib/result.ts` (`Result`, `ok()`, `fail()`, messages génériques par code). Codes :
`UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION`, `NOT_FOUND`, `DUPLICATE`, `NAME_TAKEN`, `NO_STAGE`,
`STAGE_NOT_EMPTY`, `LAST_STAGE`, `INTERNAL`.
`details` n'expose que des informations du **même workspace** (ex. l'identifiant du contact existant lors d'un doublon,
pour proposer « Voir la fiche »).

## Structure type d'une Server Action
```ts
'use server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getWorkspaceContext } from '@/server/services/workspace-context'; // session + membership (voir security.md)

const schema = z.object({
  email: z.string().email(),
  firstName: z.string().max(100).optional(),
  pipelineStageId: z.string().uuid(),
});

export async function createContact(input: unknown): Promise<Result<ContactSummary>> {
  const ctx = await getWorkspaceContext();
  if (!ctx) return { success: false, error: 'Non authentifié', code: 'UNAUTHORIZED' };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Données invalides', code: 'VALIDATION' };

  try {
    // Contact + Activité « création » dans la même transaction (règle : toute action sur un contact trace une Activité)
    const contact = await createContactWithActivity(ctx, parsed.data); // service dans server/services/
    return { success: true, data: contact };
  } catch (e) {
    logger.error('[createContact]', e);
    return { success: false, error: 'Erreur serveur', code: 'INTERNAL' };
  }
}
```

## Règles
1. **Toujours valider avec Zod** avant toute écriture DB
2. **Toujours vérifier la session** pour les actions protégées
3. **Jamais de `console.log`** en dehors du développement — utiliser un logger structuré
4. **Un fichier par domaine** dans `server/actions/` (ex: `contacts.ts`, pas une action par fichier)
5. **Toujours scoper au workspace** : `workspaceId` issu du contexte serveur, jamais de l'input (voir `security.md` §2)
6. **Contrat inter-modules** : `POST /api/contacts` (upsert par email, scopé au workspace) est le seul point
   d'entrée des modules de capture vers le CRM — ne pas créer de chemin d'écriture concurrent (voir `docs/PRD.md` §6)
7. **Les webhooks Stripe** vivent dans `src/app/api/webhooks/stripe/route.ts` — jamais en Server Action (signature à vérifier en edge/node runtime)
