# PRD Central — Plateforme tout-en-un pour coachs et formateurs

**Projet :** BLM Consulting — Plateforme SaaS de gestion d'activité commerciale
**Statut de ce document :** référence permanente, modifiée uniquement via le Journal de bord (voir document séparé)

---

## 1. Vision et contexte

Medo est entrepreneure et coach, spécialisée en développement business et personnel. Elle accompagne deux publics : des femmes actives professionnellement qui cherchent à révéler leurs talents et construire une carrière ou une activité complémentaire épanouissante, et des entreprises qui souhaitent développer leurs collaborateurs.

Aujourd'hui, son activité repose sur une accumulation d'outils déconnectés : Systeme.io, Calendly, Zoom, Canva, ChatGPT, des outils Google, et n8n pour automatiser certains flux. Sa base de contacts (~5000 emails, 10 000+ abonnés Facebook) n'est pas segmentée. La génération de leads passe par du contenu organique Facebook, des webinaires et des challenges.

**Objectif du produit :** construire une plateforme unique qui centralise la prospection, le marketing par email, la gestion de formations, le suivi client, la vente de produits digitaux, la gestion des réseaux sociaux et la publication de contenu de blog.

**Double horizon stratégique :**
1. **Court terme :** un outil interne pour Medo et son équipe (2-3 personnes), qui remplace la pile d'outils actuelle et exploite enfin la base de contacts existante
2. **Long terme :** un produit revendable à d'autres coachs, formateurs et entrepreneurs en ligne — ce qui impose des choix d'architecture pensés pour le multi-utilisateur dès le premier jour, même si un seul client (Medo) l'utilise au départ

## 2. Utilisateurs de la plateforme

- **Utilisateur principal actuel :** Medo, en tant qu'administratrice de son propre espace de travail
- **Utilisateurs secondaires actuels :** 1 à 2 membres d'équipe, avec des rôles à granularité simple (admin, éditeur, lecture seule)
- **Utilisateurs futurs (phase de revente) :** d'autres coachs et formateurs indépendants, chacun dans son propre espace de travail cloisonné

> Distinction importante : les "contacts" (prospects, clientes, élèves de Medo) ne sont **pas** des utilisateurs de la plateforme. Ce sont des données gérées par la plateforme. Cette distinction structure tout le modèle de permissions.

## 3. Principe d'architecture central : le contact comme colonne vertébrale

Le choix fondateur du projet est de ne pas traiter chaque module (quiz, calendrier social, prise de RDV, formations, blog) comme une brique indépendante, mais de les organiser autour d'un objet central unique : **le contact**.

- **Modules qui alimentent le CRM** (créent ou enrichissent une fiche contact) : Lead Magnet Manager (quiz, formulaire, challenge, webinaire), Prise de rendez-vous, Formations (à l'achat/inscription)
- **Modules qui consomment le CRM** (utilisent la donnée contact pour agir) : Email marketing automation, Pipeline commercial
- **Modules qui génèrent du trafic vers les points d'entrée** (plus périphériques au CRM) : Réseaux sociaux, Blog

Ce principe a une conséquence concrète : chaque nouveau module de capture de données (actuel ou futur) doit écrire dans la même table `contacts`, via le même contrat d'API, plutôt que de maintenir sa propre base de données de leads.

## 4. Décisions d'architecture actées

- **Multi-tenant dès le premier jour** : chaque table métier porte un `workspace_id`. Retrofitter le multi-tenant sur des données réelles plus tard serait un chantier bien plus coûteux que de le prévoir maintenant.
- **CRM en fondation, mais pas en point de départ du parcours utilisateur final** : le CRM est construit en premier parce qu'il est le réceptacle de données nécessaire à tout le reste, pas parce que c'est ce qu'un prospect voit en premier (un prospect voit d'abord un quiz, une publication sociale, ou un article de blog).
- **Principe de révélation 70/30** (spécifique au Lead Magnet Manager, mais qui reflète une philosophie produit plus large) : chaque outil de capture donne une valeur réelle et suffisante gratuitement, mais réserve la recommandation ultra-personnalisée à l'accompagnement payant — pour préserver le rôle du coaching individuel plutôt que de le rendre superflu.
- **Interface entièrement en français**, avec une structure de code prête pour l'internationalisation future (utile en cas de revente à des marchés non francophones).

## 5. Feuille de route — les 7 phases

Développement strictement séquentiel, phase verrouillée avant de passer à la suivante (pas de développement parallèle).

| # | Phase | Objectif en une ligne |
|---|---|---|
| 1 | CRM | Créer le réceptacle central de données (contacts, pipeline, segmentation) |
| 2 | Lead Magnet Manager | Capturer des leads qualifiés (quiz, formulaire, challenge, webinaire), en intégrant le quiz existant |
| 3 | Email Marketing Automation | Nourrir et convertir les contacts via des séquences automatisées |
| 4 | Prise de rendez-vous | Faciliter et fiabiliser la prise de RDV commerciale |
| 5 | Réseaux sociaux | Planifier et mesurer la présence sur les réseaux, avec attribution vers le CRM |
| 6 | Formations et produits digitaux | Monétiser via formations et produits, avec suivi élève |
| 7 | Blog | Générer du trafic organique et capter des leads via le contenu |

## 6. Contrats d'intégration entre modules

Pour que chaque phase s'emboîte proprement dans les précédentes sans réécriture, voici les points de contact déjà identifiés :

| Module source | Module cible | Mécanisme |
|---|---|---|
| Lead Magnet Manager (Phase 2) | CRM | Écriture directe via `POST /api/contacts` (upsert par email), remplaçant le webhook n8n externe actuel |
| Prise de rendez-vous (Phase 4) | CRM | Chaque RDV crée une Activité sur la fiche contact concernée |
| Formations (Phase 6) | CRM | Un achat/inscription change le type du contact en "Élève" et crée une Activité |
| CRM | Email Marketing (Phase 3) | Les tags et étapes du pipeline déclenchent les séquences automatisées |
| Réseaux sociaux (Phase 5) | Lead Magnet Manager / CRM | Liens trackés (UTM) reliant une publication à l'origine d'un contact capté |
| Blog (Phase 7) | Lead Magnet Manager / CRM | Formulaires de capture intégrés dans les articles, même contrat que les autres formulaires |

## 7. Vocabulaire officiel de l'interface (français)

| Terme technique | Libellé interface |
|---|---|
| `contact` (prospect/client/eleve) | Prospect / Client / Élève |
| `pipeline_stage` | Étape |
| `tag` | Étiquette |
| `interaction` | Activité |
| `source` | Origine |
| Vue Kanban du pipeline | Parcours (anciennement « Parcours commercial ») |
| Filtre enregistré (ex. « Chaudes, jamais contactées ») | Segment |

Ce vocabulaire s'applique à tous les modules, présents et futurs — un nouveau module ne doit pas introduire de terme concurrent pour un concept déjà nommé.

## 8. Règles transverses (valables pour toutes les phases)

- Toute donnée métier est rattachée à un `workspace_id` — aucune exception, même pour un module qui semble "simple"
- Toute action modifiant un contact (changement d'étape, ajout de tag, RDV pris, achat) génère une Activité dans son fil d'historique
- Conformité RGPD : consentement explicite tracé, désinscription possible à tout moment
- L'interface reste en français à travers tous les modules

## 9. Méthode de travail

- **Vibecoding** : l'implémentation est déléguée à des agents de code IA (principalement Claude Code) ; le rôle de Medo est l'architecture, les décisions produit et la validation
- **Développement phase-verrouillée** : chaque phase est terminée avant de démarrer la suivante
- **Documentation avant code** : chaque phase reçoit une spécification technique et un PRD avant toute ligne de code
- **Traçabilité des écarts** : tout oubli, erreur ou amélioration découverte après coup est consigné dans le Journal de bord avant modification du document source concerné

## 10. Indicateurs de succès (à affiner au fil de l'avancement)

Ces indicateurs sont des pistes de départ, à ajuster une fois que des données réelles seront disponibles :
- Taux de segmentation de la base de contacts existante (actuellement 0%)
- Taux de conversion capture → rendez-vous pris
- Taux de conversion rendez-vous → client/élève
- Réduction du nombre d'outils tiers utilisés au fil des phases

---

*Document de référence permanent. Toute modification substantielle doit d'abord être actée dans le Journal de bord.*
