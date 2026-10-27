export type ModuleStatus = "active" | "next" | "later";

export type MockModule = {
  readonly slug: string;
  readonly title: string;
  readonly phase: number;
  readonly summary: string;
  readonly status: ModuleStatus;
  readonly feeds: string;
  readonly epics: readonly { readonly name: string; readonly goal: string }[];
};

/** Les 7 phases de `docs/ROADMAP.md`, avec le lien de chaque module au contact (PRD §3 et §6). */
export const MOCK_MODULES: readonly MockModule[] = [
  {
    slug: "lead-magnets",
    title: "Lead magnets",
    phase: 2,
    summary: "Capter des contacts qualifiés : quiz, formulaire, challenge, webinaire.",
    status: "next",
    feeds: "Écrit dans le CRM par POST /api/contacts (remplace le webhook n8n).",
    epics: [
      { name: "Migration du quiz existant", goal: "Le quiz écrit directement dans le CRM" },
      { name: "Formulaire simple", goal: "Capture rapide sans logique de scoring" },
      { name: "Challenge multi-jours", goal: "Séquence de contenu avant la vente" },
      { name: "Webinaire", goal: "Inscription, rappels, remplacement partiel de Systeme.io" },
      { name: "Tracking d'attribution (UTM)", goal: "Savoir quel canal génère quel contact" },
    ],
  },
  {
    slug: "emails",
    title: "Emails",
    phase: 3,
    summary: "Nourrir et convertir les contacts par des séquences automatiques et des campagnes.",
    status: "later",
    feeds: "Consomme le CRM : étiquettes et étapes déclenchent les séquences.",
    epics: [
      { name: "Séquences automatisées", goal: "Déclenchées par étiquettes et événements" },
      { name: "Segmentation et campagnes", goal: "Envois ciblés hors séquence" },
      { name: "Modèles réutilisables", goal: "Gain de temps et cohérence" },
      { name: "Statistiques d'engagement", goal: "Taux d'ouverture et de clic" },
      { name: "Conformité RGPD", goal: "Désabonnement et consentement tracé" },
    ],
  },
  {
    slug: "rendez-vous",
    title: "Rendez-vous",
    phase: 4,
    summary: "Faciliter et fiabiliser la prise de rendez-vous commerciale.",
    status: "later",
    feeds: "Chaque rendez-vous crée une Activité sur la fiche du contact.",
    epics: [
      { name: "Calendrier de disponibilités", goal: "Créneaux configurables" },
      { name: "Page de réservation publique", goal: "Prise de rendez-vous autonome" },
      { name: "Rappels automatiques", goal: "Réduction des absences" },
      { name: "Intégration visio", goal: "Lien généré automatiquement" },
      { name: "Calendrier externe", goal: "Éviter les doubles réservations" },
    ],
  },
  {
    slug: "reseaux-sociaux",
    title: "Réseaux sociaux",
    phase: 5,
    summary: "Planifier, publier et mesurer la présence en ligne, avec attribution vers le CRM.",
    status: "later",
    feeds: "Liens trackés (UTM) reliant une publication à l'origine d'un contact.",
    epics: [
      { name: "Calendrier éditorial", goal: "Vue de planification des publications" },
      { name: "Publication programmée", goal: "Mise en ligne automatique" },
      { name: "Bibliothèque de contenus", goal: "Réutilisation de visuels et de textes" },
      { name: "Statistiques de performance", goal: "Portée et engagement" },
      { name: "Liens trackés", goal: "Attribution vers le CRM" },
    ],
  },
  {
    slug: "formations",
    title: "Formations",
    phase: 6,
    summary: "Monétiser par des formations et des produits digitaux, avec suivi des élèves.",
    status: "later",
    feeds: "Un achat ou une inscription passe le contact en Élève et crée une Activité.",
    epics: [
      { name: "Création de formations", goal: "Modules et leçons multi-format" },
      { name: "Espace apprenant", goal: "Accès sécurisé, suivi de progression" },
      { name: "Produits digitaux", goal: "Ebooks, modèles, masterclass" },
      { name: "Quiz d'évaluation", goal: "Validation des acquis" },
      { name: "Gestion des accès", goal: "Achat unique ou abonnement" },
    ],
  },
  {
    slug: "blog",
    title: "Blog",
    phase: 7,
    summary: "Générer du trafic organique et capter des contacts par le contenu.",
    status: "later",
    feeds: "Formulaires intégrés aux articles, même contrat que les autres captures.",
    epics: [
      { name: "Éditeur d'articles", goal: "Rédaction avec SEO on-page" },
      { name: "Organisation du contenu", goal: "Catégories et étiquettes" },
      { name: "Formulaires intégrés", goal: "Capture de contacts dans les articles" },
      { name: "Statistiques de trafic", goal: "Sources et sujets performants" },
    ],
  },
];

export function moduleBySlug(slug: string): MockModule | undefined {
  return MOCK_MODULES.find((item) => item.slug === slug);
}
