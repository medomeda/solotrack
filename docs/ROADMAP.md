# Feuille de route par épics — vue globale des 7 phases

**Niveau de détail :** épics uniquement (pas de tâches). Le détail complet (user stories, tâches, statut) est rédigé phase par phase, uniquement quand la phase devient active — voir `docs/PRD.md` section 9 pour la logique de développement phase-verrouillée.

Cette liste peut évoluer légèrement au fil de l'avancement : chaque ajustement significatif doit être noté dans `docs/JOURNAL.md`.

---

## Phase 1 — CRM 🟢 Active

| Épic | Objectif |
|---|---|
| 1.1 Gestion des contacts | Créer, consulter, modifier une fiche contact |
| 1.2 Parcours commercial (Kanban) | Visualiser et faire progresser les contacts par étape |
| 1.3 Import / export | Absorber la base existante et extraire des sélections |
| 1.4 Segmentation | Étiquettes, filtres, recherche |
| 1.5 Fil d'activité | Historique chronologique par contact |
| 1.6 Fondations techniques | Multi-tenant (isolation par workspaceId, RLS ensuite), authentification, onboarding |

→ Backlog détaillé disponible dans `docs/TASKS.md`

## Phase 2 — Lead Magnet Manager ⚪ À venir

| Épic | Objectif |
|---|---|
| 2.1 Migration du quiz existant | Faire écrire le quiz directement dans le CRM, remplacer le webhook n8n |
| 2.2 Formulaire simple | Capture rapide sans logique de scoring |
| 2.3 Challenge multi-jours | Séquence de contenu engageante avant la vente |
| 2.4 Webinaire | Inscription, rappels, remplacement partiel de Systeme.io |
| 2.5 Tracking d'attribution (UTM) | Savoir quel canal génère quel contact |

## Phase 3 — Email Marketing Automation ⚪ À venir

| Épic | Objectif |
|---|---|
| 3.1 Séquences automatisées | Déclenchées par tags/événements CRM |
| 3.2 Segmentation & campagnes ponctuelles | Envois ciblés hors séquence |
| 3.3 Templates réutilisables | Gain de temps et cohérence |
| 3.4 Statistiques d'engagement | Taux d'ouverture/clic |
| 3.5 Conformité RGPD | Désabonnement et traçabilité du consentement |

## Phase 4 — Prise de rendez-vous ⚪ À venir

| Épic | Objectif |
|---|---|
| 4.1 Calendrier de disponibilités | Créneaux configurables |
| 4.2 Page de réservation publique | Prise de RDV autonome |
| 4.3 Rappels automatiques | Réduction du no-show |
| 4.4 Intégration visio | Lien généré automatiquement |
| 4.5 Synchronisation calendrier externe | Éviter les doubles réservations |

## Phase 5 — Réseaux sociaux ⚪ À venir

| Épic | Objectif |
|---|---|
| 5.1 Calendrier éditorial | Vue de planification des publications |
| 5.2 Publication programmée | Automatisation de la mise en ligne |
| 5.3 Bibliothèque de contenus | Réutilisation de visuels/textes |
| 5.4 Statistiques de performance | Portée et engagement |
| 5.5 Liens trackés | Attribution vers le CRM |

## Phase 6 — Formations et produits digitaux ⚪ À venir

| Épic | Objectif |
|---|---|
| 6.1 Création de formations | Modules/leçons multi-format |
| 6.2 Espace apprenant | Accès sécurisé, suivi de progression |
| 6.3 Vente de produits digitaux | Ebooks, templates, masterclass |
| 6.4 Quiz d'évaluation | Validation d'acquis pédagogique |
| 6.5 Gestion des accès | Achat unique vs abonnement |

## Phase 7 — Blog ⚪ À venir

| Épic | Objectif |
|---|---|
| 7.1 Éditeur d'articles | Rédaction avec SEO on-page |
| 7.2 Organisation du contenu | Catégories et tags |
| 7.3 Formulaires intégrés | Capture de leads dans les articles |
| 7.4 Statistiques de trafic | Sources et sujets performants |

---

*Ce document donne la vue d'ensemble du "quoi" par phase. Le "comment" détaillé (tâches, critères d'acceptation) n'est produit que pour la phase active, dans `docs/TASKS.md` (archivé dans `docs/phases/phase-N-backlog.md` une fois la phase close).*
