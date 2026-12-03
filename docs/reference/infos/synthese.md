**DOSSIER DE SYNTHÈSE & CAHIER DES CHARGES PRODUIT** 

# **Plateforme Tout-en-Un pour Coachs & Entrepreneurs en Ligne** 

De la vision globale boostée à l'IA à la feuille de route technique pas-à-pas (MVP Brique 1 : CRM & Socle Central) 

## **1. Synthèse de nos échanges & Évolution de la vision** 

Nos échanges ont permis de structurer un projet ambitieux : la création d'une plateforme web tout-en-un destinée aux coachs, formateurs et entrepreneurs en ligne. L'objectif fondamental est de remplacer l'empilement coûteux et complexe d'outils disparates (Excel, Notion, Typeform, Mailchimp, Teachable, Calendly) par un écosystème unique, fluide et centré sur la donnée client. 

#### **Pivot stratégique retenu : Approche pragmatique « Briques Légères »** 

Plutôt que de développer immédiatement une plateforme lourde intégrant l'Intelligence Artificielle sur tous les fronts, nous avons acté une approche modulaire progressive. Dans un premier temps, nous mettons l'IA en pause pour bâtir une fondation saine, personnalisée et évolutive, en commençant par la Brique 1 : le CRM / Socle Central. 

## **2. Cartographie de l'écosystème cible (6 Modules)** 

À terme, la plateforme couvrira l'intégralité du parcours client sous forme d'un écosystème circulaire où chaque module alimente le suivant : 

|**Module**|**Rôle dans le parcours**|**Apport IA prévu (Phase ultérieure)**|
|---|---|---|
|**Cerveau / Profil de Marque**|Centralise l'identité visuelle (couleurs,<br>polices), le ton de voix, la cible et les<br>offres.|Prompt système persistant garantissant<br>la cohérence de tous les contenus<br>générés.|
|**Module 1 : CRM & Prospects**|Colonne vertébrale : fiches contacts<br>360°, pipeline Kanban, timeline<br>d'interactions et sources.|Lead scoring automatique, analyse<br>comportementale et suggestion de la<br>prochaine action.|
|**Module 2 : Quiz (Lead Magnet)**|Capture et qualification dynamique des<br>prospects via des questionnaires<br>interactifs.|Génération des questions, profils de<br>résultats personnalisés et auto-<br>segmentation.|
|**Module 3 : Landing Pages**|Pages de capture et de vente No-Code<br>respectant la charte graphique de la<br>marque.|Copywriting automatique (AIDA/PAS)<br>et A/B testing prédictif des titres et<br>boutons.|



|**Module 4 : Email Marketing**|Campagnes newsletters et séquences<br>automatisées déclenchées par le<br>comportement CRM.|Rédaction assistée, séquences de<br>relance sur-mesure et nettoyage<br>automatique de liste.|
|---|---|---|
|**Module 5 : Réseaux Sociaux**|Calendrier éditorial multicanal<br>(LinkedIn, Instagram, TikTok) pour<br>attirer du trafic.|Recyclage automatique (Auto-<br>Repurposing) des emails/notes en<br>posts et Smart Timing.|
|**Module 6 : Analytics & ROI**|Suivi des indicateurs clés et traçabilité<br>exacte de la source de chaque client.|Rapports narratifs hebdomadaires<br>traduisant les chiffres en<br>recommandations concrètes.|



### **Traçabilité des sources d'acquisition** 

Un point clé identifié est la nécessité de connaître l'origine exacte de chaque prospect afin de mesurer le retour sur investissement (ROI) de chaque canal : 

- **Tracking technique automatique :** Injection et lecture transparente des paramètres UTM dans les URLs partagées (ex. ?utm_source=instagram) et capture du site référent. 

- **Tracking déclaratif :** Intégration d'une question d'origine dans les formulaires et quiz pour pallier les restrictions liées aux cookies. 

- **Réconciliation dans le CRM :** Affichage de la source principale et de l'historique complet des points de contact au sommet de chaque fiche client. 

## **3. Feuille de route de construction : Approche par Briques** 

Pour éviter toute complexité technique inutile et obtenir un outil utilisable rapidement, le développement s'organise en 4 briques successives sans IA dans un premier temps : 

- **Brique 1 (Priorité immédiate) — Le Socle CRM :** Centralisation des contacts, pipeline visuel, fiche client 360°, notes de séance et import/export CSV. 

- **Brique 2 — Le Module Acquisition :** Création de formulaires et de quiz dynamiques connectés directement au CRM pour alimenter la base automatiquement. 

- **Brique 3 — L'Espace Membre Client :** Portail sécurisé aux couleurs de la marque regroupant les formations (vidéos, PDF), les liens Zoom et les documents partagés. 

- **Brique 4 — L'Automatisation des Communications :** Gestion intégrée des prises de rendez-vous, rappels automatiques et séquences d'emails transactionnels. 

## **4. Cahier des Charges (PRD) — MVP Brique 1 : CRM & Socle Central** 

### **4.1 Problèmes résolus & Objectifs du MVP** 

- **Problèmes résolus :** Dispersion des données clients entre plusieurs outils (Excel, Notion, emails) ; perte de temps avant chaque séance de coaching pour retrouver le contexte ; manque de visibilité sur l'avancement des prospects. 

- **Objectif principal :** Centraliser 100 % des données contacts dans une interface unique, rapide et intuitive offrant une vue à 360° sur chaque prospect ou client. 

- **Critères de succès :** Création et recherche d'un contact en moins de 3 secondes ; gestion fluide du pipeline en glisser-déposer (Drag-and-Drop) ; prise de notes de séance instantanée ; migration facile via import/export CSV. 

**4.2 Architecture de la Base de Données (5 Tables Relationnelles)** 

|**Table**|**Champs principaux & Types**|**Rôle & Relations**|
|---|---|---|
|**contacts**|id (UUID), first_name, last_name, email<br>(Unique), phone, avatar_url, status<br>(prospect, active_client, past_client,<br>inactive), pipeline_stage (new_lead,<br>discovery_call, proposal_sent, won),<br>source, created_at, updated_at|Table centrale stockant la carte d'identité<br>de chaque prospect ou client.|
|**interactions**|id (UUID), contact_id (FK), type<br>(coaching_note, quiz_completed,<br>call_booked, email_sent, system_event),<br>title, content (Text), occurred_at|Journal chronologique de tous les<br>événements liés à un contact (1-N).|
|**purchases_access**|id (UUID), contact_id (FK), product_name,<br>amount (Decimal), currency,<br>payment_status (paid, pending,<br>active_subscription, cancelled),<br>access_granted (Bool), purchased_at|Historique financier et gestion des droits<br>d'accès aux offres/formations (1-N).|
|**tags**|id (UUID), name (Unique), color (Hex)|Référentiel des étiquettes de<br>segmentation personnalisées.|
|**contact_tags**|contact_id (FK), tag_id (FK)|Table pivot reliant les contacts et leurs<br>tags (relation N-N).|



### **4.3 Découpage Fonctionnel : Blocs, Epics, Features & Tâches** 

#### **BLOC 1 : Socle Technique & Authentification** 

- **EPIC 1.1 — Initialisation de l'architecture et sécurité :** 

- **Feature 1.1.1 (Setup & Base de données) :** Initialiser le projet (Next.js / React + TailwindCSS + TypeScript et PostgreSQL / Supabase) ; créer les migrations des 5 tables avec suppression en cascade ; générer un script de données fictives (Seed de 25 contacts). 

- **Feature 1.1.2 (Authentification Administrateur) :** Mettre en place une page de connexion sécurisée (Email / Mot de passe) réservée à la coach et protéger toutes les routes et API via un middleware. 

#### **BLOC 2 : Gestion Globale des Contacts (Vues Liste & Pipeline)** 

- **EPIC 2.1 — CRUD Contacts & Segmentation :** 

- **Feature 2.1.1 (Création et édition rapide) :** Développer une modale/tiroir latéral « Nouveau Contact » avec validation d'email, sélection du statut, de l'étape pipeline, de la source et gestion dynamique des tags colorés. 

- **EPIC 2.2 — Navigation Multi-Vues & Recherche :** 

- **Feature 2.2.1 (Vue Tableau) :** Afficher la liste paginée des contacts (Nom, Email, Statut, Tags, Source, Dernière interaction) avec tri par colonne. 

- **Feature 2.2.2 (Vue Pipeline Kanban) :** Afficher les colonnes d'avancement (Nouveau Lead, RDV Bilan pris, Proposition envoyée, Client gagné) avec glisser-déposer (Drag-and-Drop) mettant à jour la base et créant automatiquement un événement dans la timeline. 

- **Feature 2.2.3 (Recherche et filtres combinés) :** Barre de recherche instantanée (nom, prénom, email) couplée à des filtres combinables par Statut, Source et Tags. 

#### **BLOC 3 : La Fiche Contact 360° (Espace de Travail Coaching)** 

- **EPIC 3.1 — Interface détaillée en deux colonnes :** 

- **Feature 3.1.1 (Colonne de gauche — Identité & Actions rapides) :** Édition directe (inline editing) des coordonnées ; boutons d'action rapide (Email mailto:, WhatsApp wa.me/, lien Zoom) ; bloc « Achats & Accès » avec ajout manuel d'une offre souscrite. 

- **Feature 3.1.2 (Colonne de droite — Timeline & Notes de séance) :** Éditeur de texte épinglé en haut pour rédiger une « Note de séance coaching » ; fil d'actualité chronologique regroupant notes, achats et changements de statut avec filtres par type d'événement. 

#### **BLOC 4 : Import / Export & Portabilité des Données** 

- **EPIC 4.1 — Migration et sauvegarde :** 

- **Feature 4.1.1 (Export CSV) :** Exportation des contacts en fichier CSV respectant les filtres actifs à l'écran. 

- **Feature 4.1.2 (Import CSV guidé) :** Assistant d'importation permettant d'associer les colonnes du fichier entrant aux champs de la table contacts, avec gestion intelligente des doublons via l'adresse email. 

### **4.4 Directives UI/UX & Architecture technique pour le développement** 

- **Design System :** Interface SaaS moderne, épurée et lumineuse (fond gris clair #F8FAFC, cartes blanches #FFFFFF, bordures fines #E2E8F0), inspirée de Linear ou Attio. 

- **Responsive Design :** Optimisée pour un usage quotidien sur ordinateur et parfaitement lisible sur mobile/tablette pour consulter une fiche client avant un rendez-vous. 

- **Modularité du code :** Organisation par dossiers métiers (/modules/contacts, /modules/pipeline, /modules/interactions) et endpoints API structurés (/api/webhooks/leads) afin de brancher facilement les futures briques (Quiz, Formulaires, Espace Membre) sans refondre le socle. 

