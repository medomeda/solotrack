/**
 * Modèles de départ fournis par la plateforme (ADR 008 §19, spec Phase 3 §12 bis.5) : constantes communes à tous les
 * workspaces, AUCUNE table ni écriture en base. Contenu au même format qu'une Campagne (`EmailContent`, version 1),
 * en blocs typés (jamais de Markdown), validé par les schémas Zod des Campagnes dans `starter-templates.test.ts`.
 * Les clés `starter:<slug>` sont stables : ne jamais en modifier une publiée (elles apparaissent dans les journaux).
 * Les emplacements `[…]` et les liens `https://lien-a-remplacer.invalid/…` bloquent le lancement tant qu'ils restent.
 */
import type { EmailBlock, EmailContent, EmailSpan } from "@/server/schemas/email-content";

export const STARTER_TEMPLATE_KEYS = [
  "starter:newsletter-mensuelle",
  "starter:bienvenue-quiz",
  "starter:invitation-atelier",
  "starter:relance-appel-decouverte",
  "starter:annonce-offre",
  "starter:temoignage-client",
  "starter:merci-apres-seance",
] as const;

export type StarterKey = (typeof STARTER_TEMPLATE_KEYS)[number];
export type StarterLocale = "fr";

export type StarterTemplate = {
  key: StarterKey;
  name: string;
  description: string;
  subject: string;
  previewText: string;
  content: EmailContent;
};

/** Résumé sûr pour le client (cartes « Modèles de départ ») : jamais de HTML ni de contenu complet. */
export type StarterTemplateSummary = {
  key: StarterKey;
  name: string;
  description: string;
  subject: string;
  /** Types des blocs, dans l'ordre (silhouette `TemplateSketch`). */
  blockTypes: EmailBlock["type"][];
};

/* -------------------------------------------------------------------------- */
/* Petits constructeurs (lisibilité des constantes)                           */
/* -------------------------------------------------------------------------- */

type TextItem = Extract<EmailBlock, { type: "text" }>["items"][number];
type SpanInput = string | EmailSpan;

const FIRST_NAME: EmailSpan = { variable: "firstName" };
const bold = (text: string): EmailSpan => ({ text, bold: true });
const italic = (text: string): EmailSpan => ({ text, italic: true });
const spans = (parts: SpanInput[]): EmailSpan[] =>
  parts.map((part) => (typeof part === "string" ? { text: part } : part));
const p = (...parts: SpanInput[]): TextItem => ({ kind: "paragraph", spans: spans(parts) });
const ul = (...items: SpanInput[][]): TextItem => ({ kind: "bullets", items: items.map(spans) });
const greeting = (): TextItem => p("Bonjour ", FIRST_NAME, ",");
const placeholderUrl = (path: string) => `https://lien-a-remplacer.invalid/${path}`;

/** Numérote les blocs `<préfixe>-1`, `<préfixe>-2`… (identifiants stables, uniques dans le Modèle). */
type BlockDraft =
  | { type: "logo" }
  | { type: "divider" }
  | { type: "heading"; text: string }
  | { type: "text"; items: TextItem[] }
  | { type: "button"; label: string; url: string };
const logo = (): BlockDraft => ({ type: "logo" });
const divider = (): BlockDraft => ({ type: "divider" });
const heading = (text: string): BlockDraft => ({ type: "heading", text });
const text = (...items: TextItem[]): BlockDraft => ({ type: "text", items });
const button = (label: string, url: string): BlockDraft => ({ type: "button", label, url });

function content(prefix: string, drafts: BlockDraft[]): EmailContent {
  return {
    version: 1,
    firstNameFallback: "",
    blocks: drafts.map((draft, index) => ({ id: `${prefix}-${index + 1}`, ...draft })),
  };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/* -------------------------------------------------------------------------- */
/* Français (textes validés par l'utilisateur le 2026-12-03)                  */
/* -------------------------------------------------------------------------- */

const FR: StarterTemplate[] = [
  {
    key: "starter:newsletter-mensuelle",
    name: "Newsletter mensuelle",
    description: "Les nouvelles du mois : un conseil, une actualité, un rendez-vous.",
    subject: "Les nouvelles de [mois], et un conseil pour vous",
    previewText: "Un conseil à appliquer cette semaine, et ce qui arrive ce mois-ci.",
    content: content("nl", [
      logo(),
      heading("Les nouvelles de [mois]"),
      text(
        greeting(),
        p(
          "Voici ce que je souhaitais partager avec vous ce mois-ci : un conseil à mettre en pratique, une actualité et un rendez-vous à noter.",
        ),
      ),
      divider(),
      heading("Le conseil du mois"),
      text(
        p(
          "[Votre conseil en deux ou trois phrases : une idée simple, un exemple concret, une action à faire cette semaine.]",
        ),
      ),
      heading("Ce qui se passe en ce moment"),
      text(ul(["[Actualité 1 : un nouveau programme, une date, une ressource]"], ["[Actualité 2]"])),
      heading("À noter dans votre agenda"),
      text(p("[Date et nature du prochain rendez-vous : atelier, direct, séance de questions-réponses.]")),
      button("En savoir plus", placeholderUrl("en-savoir-plus")),
      divider(),
      text(
        p(
          "Merci de me lire. Si une question vous trotte dans la tête, répondez simplement à cet e-mail : je lis chaque réponse.",
        ),
        p("À très bientôt,"),
        p("[Votre prénom]"),
      ),
    ]),
  },
  {
    key: "starter:bienvenue-quiz",
    name: "Bienvenue après le quiz",
    description: "Pour les contacts d'un même résultat de quiz : merci, résultat, appel découverte.",
    subject: "Bonjour {{prenom}}, votre résultat et la prochaine étape",
    previewText: "Merci d'avoir répondu au quiz. Voici ce que votre résultat dit de vous.",
    content: content("bq", [
      logo(),
      heading("Merci d'avoir répondu au quiz"),
      text(
        greeting(),
        p("Merci d'avoir pris quelques minutes pour répondre à « [Nom du quiz] ». C'est un premier pas, et il compte."),
      ),
      heading("Votre résultat : [Nom du résultat]"),
      text(
        p(
          "[En deux ou trois phrases, ce que ce résultat révèle : la force sur laquelle vous appuyer, le point qui vous freine aujourd'hui.]",
        ),
      ),
      heading("La prochaine étape"),
      text(
        p(
          "Le plus utile maintenant : en parler ensemble pendant 30 minutes. Lors de cet appel découverte, nous faisons le point sur votre situation et je vous indique la piste la plus adaptée. C'est ",
          bold("gratuit et sans engagement"),
          ".",
        ),
      ),
      button("Réserver mon appel découverte", placeholderUrl("prise-de-rendez-vous")),
      text(
        p("Vous préférez d'abord poser une question ? Répondez à cet e-mail, je vous réponds personnellement."),
        p("À très vite,"),
        p("[Votre prénom]"),
      ),
    ]),
  },
  {
    key: "starter:invitation-atelier",
    name: "Invitation à un atelier",
    description: "Inviter à un atelier ou un webinaire : date, programme, inscription.",
    subject: "Atelier le [date] – [Titre de l'atelier]",
    previewText: "Une heure pour avancer concrètement, avec du temps pour vos questions.",
    content: content("at", [
      logo(),
      heading("[Titre de l'atelier]"),
      text(
        greeting(),
        p("J'organise un atelier et j'aimerais beaucoup vous y retrouver."),
        ul(
          [bold("Quand :"), " [Date de l'atelier], de [heure de début] à [heure de fin]"],
          [bold("Où :"), " [En ligne, ou adresse du lieu]"],
          [bold("Pour qui :"), " [Public visé]"],
          [bold("Tarif :"), " [Gratuit, ou prix]"],
        ),
      ),
      heading("Ce que vous allez en retirer"),
      text(ul(["[Bénéfice 1]"], ["[Bénéfice 2]"], ["[Bénéfice 3]"])),
      button("Je m'inscris", placeholderUrl("inscription-atelier")),
      text(
        p("Les places sont limitées à [nombre] participants, pour garder du temps pour vos questions."),
        p("Au plaisir de vous y voir,"),
        p("[Votre prénom]"),
      ),
    ]),
  },
  {
    key: "starter:relance-appel-decouverte",
    name: "Relance appel découverte",
    description: "Reprendre contact avec un prospect et lui proposer un appel découverte.",
    subject: "Bonjour {{prenom}}, et si on prenait 30 minutes pour en parler",
    previewText: "Un échange gratuit et sans engagement pour faire le point.",
    // Ton de message personnel, sans titre
    content: content("ra", [
      logo(),
      text(
        greeting(),
        p(
          "Il y a quelque temps, vous vous êtes intéressé(e) à [sujet : le quiz, l'atelier, le programme]. Je voulais prendre de vos nouvelles.",
        ),
        p(
          "Si la question est toujours d'actualité pour vous, je vous propose un appel découverte de 30 minutes. L'idée est simple :",
        ),
        ul(
          ["faire le point sur votre situation actuelle ;"],
          ["clarifier ce que vous voulez vraiment ;"],
          ["repartir avec une première piste concrète, que nous travaillions ensemble ou non."],
        ),
      ),
      button("Choisir un créneau", placeholderUrl("prise-de-rendez-vous")),
      text(
        p(
          "C'est gratuit et sans engagement. Et si ce n'est pas le bon moment, répondez simplement « plus tard » : je comprendrai très bien.",
        ),
        p("Belle journée,"),
        p("[Votre prénom]"),
      ),
    ]),
  },
  {
    key: "starter:annonce-offre",
    name: "Annonce d'une offre",
    description: "Annoncer l'ouverture d'un programme ou d'une offre d'accompagnement.",
    subject: "[Nom du programme] ouvre ses portes",
    previewText: "Les inscriptions sont ouvertes. Tout ce qu'il faut savoir en deux minutes.",
    content: content("of", [
      logo(),
      heading("[Nom du programme] : les inscriptions sont ouvertes"),
      text(
        greeting(),
        p(
          "Depuis plusieurs mois, beaucoup d'entre vous me parlent de [difficulté fréquente]. J'ai conçu [Nom du programme] pour y répondre.",
        ),
      ),
      heading("Pour qui"),
      text(p("Pour vous si [situation de la personne] et que vous voulez [résultat visé].")),
      heading("Ce que comprend le programme"),
      text(
        ul(
          ["[Élément 1 : nombre de séances, durée]"],
          ["[Élément 2 : supports, exercices]"],
          ["[Élément 3 : suivi entre les séances]"],
        ),
      ),
      heading("Les informations pratiques"),
      text(
        ul(
          [bold("Démarrage :"), " [date]"],
          [bold("Durée :"), " [durée]"],
          [bold("Tarif :"), " [prix et facilités de paiement]"],
          [bold("Places :"), " [nombre]"],
        ),
      ),
      button("Découvrir le programme", placeholderUrl("programme")),
      text(
        p(
          "Une question avant de vous décider ? Répondez à cet e-mail ou réservez un appel découverte : nous verrons ensemble si c'est le bon moment pour vous.",
        ),
        p("Bien à vous,"),
        p("[Votre prénom]"),
      ),
    ]),
  },
  {
    key: "starter:temoignage-client",
    name: "Témoignage client",
    description: "Raconter le parcours d'un client, avec son accord, et inviter à un échange.",
    subject: "Comment [Prénom du client] a [résultat obtenu]",
    previewText: "Une histoire vraie, partagée avec l'accord de la personne.",
    content: content("te", [
      logo(),
      heading("L'histoire de [Prénom du client]"),
      text(
        greeting(),
        p(
          "Aujourd'hui, je laisse la parole à [Prénom du client], que j'ai accompagné(e) pendant [durée]. Je partage son histoire avec son accord.",
        ),
      ),
      heading("Le point de départ"),
      text(p("[Sa situation avant l'accompagnement, en deux phrases.]")),
      heading("Ce que nous avons travaillé"),
      text(p("[Les deux ou trois étapes clés de l'accompagnement.]")),
      heading("Aujourd'hui"),
      text(
        p(italic("« [Citation du client, avec ses propres mots.] »")),
        p("– [Prénom du client], [métier ou situation]"),
      ),
      divider(),
      text(p("Si son histoire vous parle, parlons de la vôtre.")),
      button("Réserver un appel découverte", placeholderUrl("prise-de-rendez-vous")),
      text(p("À bientôt,"), p("[Votre prénom]")),
    ]),
  },
  {
    key: "starter:merci-apres-seance",
    name: "Merci après une séance",
    description: "Après une séance : remerciement, points clés, action et prochain rendez-vous.",
    subject: "Merci {{prenom}} pour notre séance",
    previewText: "Ce que nous avons vu ensemble et votre prochaine étape.",
    content: content("ms", [
      logo(),
      heading("Merci pour cette séance"),
      text(greeting(), p("Merci pour votre confiance et pour la qualité de nos échanges du [date de la séance].")),
      heading("Ce que nous avons vu"),
      text(ul(["[Point clé 1]"], ["[Point clé 2]"], ["[Point clé 3]"])),
      heading("Votre action pour les prochains jours"),
      text(
        p("[Une action simple et concrète à réaliser avant notre prochaine séance.]"),
        p("Notre prochaine séance : ", bold("[date et heure]"), "."),
      ),
      button("Réserver ma prochaine séance", placeholderUrl("prise-de-rendez-vous")),
      text(
        p("Entre deux séances, vous pouvez me répondre ici si une question se présente."),
        p("À très bientôt,"),
        p("[Votre prénom]"),
      ),
    ]),
  },
];

/** Une table par langue, mêmes clés partout (structure prête pour l'i18n, ADR 008 §19). */
const STARTERS_BY_LOCALE: Readonly<Record<StarterLocale, readonly StarterTemplate[]>> = deepFreeze({ fr: FR });

/* -------------------------------------------------------------------------- */
/* Lecture                                                                    */
/* -------------------------------------------------------------------------- */

/** Objets gelés en profondeur : ne jamais les insérer tels quels (copier, voir `createCampaignFromStarter`). */
export function getStarterTemplates(locale: StarterLocale = "fr"): readonly StarterTemplate[] {
  return STARTERS_BY_LOCALE[locale];
}

export function isStarterKey(value: unknown): value is StarterKey {
  return typeof value === "string" && (STARTER_TEMPLATE_KEYS as readonly string[]).includes(value);
}

export function getStarterTemplate(key: StarterKey, locale: StarterLocale = "fr"): StarterTemplate | null {
  return getStarterTemplates(locale).find((starter) => starter.key === key) ?? null;
}

/** Données publiques de la plateforme (aucune donnée de workspace) : appelée par les pages après `getWorkspaceContext()`. */
export function listStarterTemplateSummaries(locale: StarterLocale = "fr"): StarterTemplateSummary[] {
  return getStarterTemplates(locale).map((starter) => ({
    key: starter.key,
    name: starter.name,
    description: starter.description,
    subject: starter.subject,
    blockTypes: starter.content.blocks.map((block) => block.type),
  }));
}
