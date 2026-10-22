# Security

Règles de sécurité applicables à tout code généré. L'agent `backend` les applique en écrivant,
l'agent `qa` les vérifie en revue avant de cocher une tâche dans `docs/TASKS.md`.

Référentiels : OWASP Top 10, OWASP API Security Top 10. Principes : moindre privilège,
défense en profondeur, **fail secure** (en cas de doute ou d'erreur, refuser plutôt qu'autoriser).

## 1. Server Actions — ordre obligatoire

1. `'use server'` en première ligne du fichier
2. Contexte workspace résolu **avant toute logique** : session valide + appartenance au workspace actif
   (`await getWorkspaceContext()` → `{ userId, workspaceId, role }`)
3. Validation Zod de l'input brut (jamais de cast direct)
4. Autorisation : le rôle permet l'action (admin / éditeur / lecture seule) et la ressource appartient à `workspaceId`
5. Logique métier, puis `revalidatePath()` après mutation
6. Retour via le `Result` de `api-conventions.md`

> Le projet est **multi-tenant** (voir `CLAUDE.md` §3) : l'unité d'isolation est le **workspace**, pas l'utilisateur.
> `getWorkspaceContext()` est un helper à créer dans `src/server/services/workspace-context.ts` par `/setup-auth`
> (épic 1.6, BetterAuth + plugin *organization*). Il ne lit **jamais** le `workspaceId` depuis l'input client.

```ts
'use server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { contacts } from '@/db/schema';
import { getWorkspaceContext } from '@/server/services/workspace-context';

const schema = z.object({ contactId: z.string().uuid() });

export async function getContact(input: unknown): Promise<Result<ContactSummary>> {
  const ctx = await getWorkspaceContext(); // session + membership, null si l'un des deux manque
  if (!ctx) return { success: false, error: 'Non authentifié', code: 'UNAUTHORIZED' };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Données invalides', code: 'VALIDATION' };

  // Isolation : on filtre TOUJOURS par workspaceId dans la requête elle-même
  const [contact] = await db
    .select({ id: contacts.id, email: contacts.email, firstName: contacts.firstName, lastName: contacts.lastName }) // select explicite, jamais la ligne complète
    .from(contacts)
    .where(and(eq(contacts.id, parsed.data.contactId), eq(contacts.workspaceId, ctx.workspaceId)))
    .limit(1);
  // Même message pour « n'existe pas » et « appartient à un autre workspace » : ne rien révéler
  if (!contact) return { success: false, error: 'Introuvable', code: 'NOT_FOUND' };

  return { success: true, data: contact };
}
```

## 2. Données et isolation multi-tenant

- **Toute table métier porte un `workspaceId`**, et **toute requête filtre par `workspaceId`** — jamais une requête filtrée sur `id` seul (IDOR inter-workspace)
- Le `workspaceId` vient toujours du contexte serveur, jamais d'un paramètre envoyé par le client
- Unicité métier scopée au workspace (ex. email de contact unique **par workspace**, pas globalement)
- Filtre applicatif `workspaceId` obligatoire dès l'épic 1.6, couvert par un test d'isolation. RLS PostgreSQL ensuite (politiques déclarées dans le schéma Drizzle, helper `withWorkspace()`, rôle applicatif non-superuser) — voir ADR 001
- `select` explicite sur ce qui est retourné — jamais de `passwordHash`, de tokens ou de champs internes côté client
- Opérations multi-tables atomiques dans `db.transaction` (voir skill `drizzle-patterns`)
- Requêtes brutes : uniquement via le template tag `sql` de Drizzle (paramétré), **aucune interpolation de chaîne**
- Identifiants non devinables (UUID — ADR 001), jamais d'ID incrémental exposé

## 3. Erreurs et logs

- Jamais de stack trace ni de message interne dans une réponse client — message générique + `code`
- Messages d'auth génériques (pas de « utilisateur introuvable » distinct de « mauvais mot de passe »)
- Logs structurés (voir skill `error-handling`), **sans donnée personnelle** (email, nom, adresse) en production
- Journaliser les actions sensibles : suppression, paiement, changement de plan

## 4. Secrets et environnement

- Aucun secret dans le code : tout passe par `.env`, avec `.env.example` à jour (agent `devops`)
- Jamais de secret dans une variable `NEXT_PUBLIC_*` (elle est exposée au navigateur)
- Aucun token ni clé API dans `localStorage` ou dans le code client
- `.env`, `.env.local` dans `.gitignore` — vérifier qu'ils n'ont jamais été commités

## 5. Webhooks Stripe

- Route dédiée `src/app/api/webhooks/stripe/route.ts`, jamais une Server Action
- Lire le corps **brut** avec `req.text()` (la signature porte sur le body brut, pas sur `req.json()`)
- Vérifier la signature avec `stripe.webhooks.constructEvent()` **avant tout traitement**
- Signature absente ou invalide : réponse 400, aucun effet de bord
- Traitement idempotent : le même événement reçu deux fois ne doit pas être appliqué deux fois

```ts
export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get('stripe-signature');
  if (!signature) return new Response('Signature manquante', { status: 400 });

  let event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return new Response('Signature invalide', { status: 400 });
  }
  // ... traitement idempotent de event
  return new Response(null, { status: 200 });
}
```

## 6. Routes API, auth et abus

- Proxy (ex-middleware, Next.js 16) de protection sur toutes les routes du dashboard (testé : voir `testing.md`) ; la vérification réelle reste côté serveur
- Méthode HTTP vérifiée sur les routes API (405 sinon)
- Rate limiting sur les endpoints d'authentification et sur `/api/webhooks/**` : activer l'option
  de rate limiting de BetterAuth pour ses routes (à vérifier dans sa documentation) et prévoir un
  limiteur dédié (dans le proxy ou service type Upstash) pour le reste
- CORS : jamais de wildcard `*` en production sur une API non publique

## 7. Frontend

- Pas de `dangerouslySetInnerHTML`, sauf contenu assaini (DOMPurify)
- Liens externes avec `rel="noopener noreferrer"`
- Validation Zod côté client pour le feedback, **toujours doublée côté serveur**
- Aucune donnée sensible dans les props passées à un composant client

## 8. En-têtes HTTP et dépendances

- En-têtes de sécurité dans `next.config` : `Strict-Transport-Security`, `X-Content-Type-Options`,
  `X-Frame-Options`, `Referrer-Policy`, et une `Content-Security-Policy` adaptée au projet
  (au minimum `connect-src` vers `https://api.stripe.com` si Stripe est utilisé côté client)
- `npm audit --audit-level=high` avant chaque déploiement (voir `/deploy-checklist`)
- Toute nouvelle dépendance passe par `dependency-guard` (voir `.claude/hooks/`)

## Checklist de revue (agent `qa`)

```
□ Chaque Server Action : contexte workspace → Zod → autorisation (rôle + workspace) → logique, dans cet ordre
□ Aucune requête sur donnée métier sans filtre workspaceId ; workspaceId jamais lu depuis l'input client
□ Test d'isolation : un membre du workspace A ne peut ni lire ni modifier une donnée du workspace B
□ Aucun select complet retourné au client
□ Aucun secret en dur, aucune variable NEXT_PUBLIC_ sensible
□ Webhook Stripe : signature vérifiée avant tout traitement
□ Aucune erreur interne exposée au client
□ Rate limiting actif sur l'auth et les webhooks
```

## Interdits

- Retourner une ressource sans avoir vérifié qu'elle appartient au workspace de l'utilisateur
- Désactiver une vérification de sécurité « pour débloquer rapidement » sans le signaler
- Logger un mot de passe, un token, une clé API ou une donnée personnelle
