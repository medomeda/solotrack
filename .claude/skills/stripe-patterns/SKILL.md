---
name: stripe-patterns
description: Patterns Stripe obligatoires (checkout, webhooks signés, portail client)
---

# Stripe Patterns

## Checkout Session (Server Action)
```ts
'use server';
import { stripe } from '@/lib/stripe';

export async function createCheckoutSession(priceId: string): Promise<Result<{ url: string }>> {
  const session = await auth();
  if (!session) return { success: false, error: 'Non authentifié' };

  const checkout = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    customer_email: session.user.email,
    success_url: `${process.env.NEXT_PUBLIC_URL}/dashboard?checkout=success`,
    cancel_url: `${process.env.NEXT_PUBLIC_URL}/pricing`,
    metadata: { userId: session.user.id },
  });

  return { success: true, data: { url: checkout.url! } };
}
```

## Webhook — vérification de signature OBLIGATOIRE
```ts
// src/app/api/webhooks/stripe/route.ts
import { stripe } from '@/lib/stripe';
import { headers } from 'next/headers';

export async function POST(req: Request) {
  const body = await req.text();
  const signature = (await headers()).get('stripe-signature')!;

  let event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (err) {
    return new Response('Signature invalide', { status: 400 });
  }

  switch (event.type) {
    case 'checkout.session.completed':
      // activer le plan en DB via metadata.userId
      break;
    case 'customer.subscription.deleted':
      // repasser l'utilisateur au plan gratuit
      break;
  }

  return new Response(null, { status: 200 });
}
```

## Règles non négociables
- Le plan de l'utilisateur n'est **jamais** activé côté client — uniquement via le webhook confirmé côté serveur
- Toujours vérifier `stripe.webhooks.constructEvent` avant de parser le payload
- Le portail client Stripe (`stripe.billingPortal.sessions.create`) remplace toute UI de gestion d'abonnement custom
