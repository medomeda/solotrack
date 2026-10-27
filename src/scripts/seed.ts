/**
 * Script : seed de démonstration (base de développement).
 *
 * Crée trois comptes partageant un workspace « BLM Consulting — Démo » :
 *   admin@blm.test  (admin)  — configure les étapes, supprime
 *   editor@blm.test (editor) — crée et fait progresser les contacts
 *   viewer@blm.test (viewer) — lecture seule
 * puis remplit le workspace d'origines, d'étiquettes et de contacts réalistes
 * (étapes parcourues, notes, scores, dates étalées sur deux mois).
 *
 * Idempotent : relancer le script ne duplique ni les comptes ni les contacts.
 * Refusé en production. Le mot de passe est commun aux trois comptes.
 *
 * Usage : npm run db:seed
 */

import { and, asc, eq } from "drizzle-orm";

import type { ContactType, SourceType } from "@/db/constants";
import { contacts, interactions, member, organization, pipelineStages, sources, tags, user } from "@/db/schema";
import type { WorkspaceRole } from "@/lib/auth-permissions";
import { db } from "@/lib/db";
import { addTagToContact, changeContactStage, createContact, updateContactNotes } from "@/server/services/contacts";
import { ensureWorkspace } from "@/server/services/provision-workspace";
import type { WorkspaceContext } from "@/server/services/workspace-context";

const WORKSPACE_NAME = "BLM Consulting — Démo";
const PASSWORD = "Demo-BLM-2026!";

const ACCOUNTS = [
  { email: "admin@blm.test", name: "Admin Démo", role: "admin" },
  { email: "editor@blm.test", name: "Éditeur Démo", role: "editor" },
  { email: "viewer@blm.test", name: "Lecteur Démo", role: "viewer" },
] as const satisfies readonly { email: string; name: string; role: WorkspaceRole }[];

/** Origines en plus de « Saisie manuelle » (provisionnée avec le workspace). */
const EXTRA_SOURCES: readonly { name: string; type: SourceType }[] = [
  { name: "Quiz en ligne", type: "quiz" },
  { name: "Formulaire de contact", type: "form" },
  { name: "Webinaire", type: "webinar" },
];

type SeedContact = {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  type: ContactType;
  /** Nom de l'étape d'arrivée (doit exister dans le workspace). */
  stage: string;
  tags: string[];
  score: number;
  notes?: string;
  /** Origine ; absent = « Saisie manuelle ». */
  source?: string;
  /** Ancienneté en jours (date de création du contact). */
  daysAgo: number;
};

const SEED_CONTACTS: readonly SeedContact[] = [
  {
    email: "awa.diallo@exemple.test",
    firstName: "Awa",
    lastName: "Diallo",
    phone: "+221 77 512 34 01",
    type: "prospect",
    stage: "Qualifié",
    tags: ["Chaud"],
    score: 82,
    notes: "Très motivée, souhaite démarrer avant la fin du mois. Relancer après son entretien.",
    source: "Quiz en ligne",
    daysAgo: 41,
  },
  {
    email: "moussa.ndiaye@exemple.test",
    firstName: "Moussa",
    lastName: "Ndiaye",
    phone: "+221 77 512 34 02",
    type: "prospect",
    stage: "Contacté",
    tags: ["Tiède"],
    score: 55,
    notes: "Premier appel : intéressé par la formule accompagnement, demande un devis.",
    daysAgo: 35,
  },
  {
    email: "fatou.sow@exemple.test",
    firstName: "Fatou",
    lastName: "Sow",
    phone: "+221 77 512 34 03",
    type: "client",
    stage: "Client",
    tags: ["Chaud"],
    score: 95,
    notes: "Cliente depuis mars. Très satisfaite, candidate au programme de parrainage.",
    daysAgo: 60,
  },
  {
    email: "ibrahima.fall@exemple.test",
    firstName: "Ibrahima",
    lastName: "Fall",
    phone: "+221 77 512 34 04",
    type: "prospect",
    stage: "Nouveau",
    tags: ["Froid"],
    score: 12,
    source: "Formulaire de contact",
    daysAgo: 6,
  },
  {
    email: "aminata.traore@exemple.test",
    firstName: "Aminata",
    lastName: "Traoré",
    phone: "+221 77 512 34 05",
    type: "student",
    stage: "Élève actif",
    tags: ["Chaud"],
    score: 88,
    notes: "Assidue. A demandé un aménagement d'horaires pour ses examens de juin.",
    daysAgo: 52,
  },
  {
    email: "cheikh.diop@exemple.test",
    firstName: "Cheikh",
    lastName: "Diop",
    phone: "+221 77 512 34 06",
    type: "prospect",
    stage: "Contacté",
    tags: ["Froid"],
    score: 28,
    source: "Webinaire",
    daysAgo: 22,
  },
  {
    email: "mariama.ba@exemple.test",
    firstName: "Mariama",
    lastName: "Ba",
    phone: "+221 77 512 34 07",
    type: "client",
    stage: "Client",
    tags: ["Tiède"],
    score: 76,
    notes: "Renouvellement à discuter en septembre.",
    daysAgo: 47,
  },
  {
    email: "ousmane.sarr@exemple.test",
    firstName: "Ousmane",
    lastName: "Sarr",
    phone: "+221 77 512 34 08",
    type: "prospect",
    stage: "Qualifié",
    tags: ["Chaud"],
    score: 71,
    notes: "Budget validé par son employeur, attend la convention.",
    source: "Quiz en ligne",
    daysAgo: 18,
  },
  {
    email: "khady.gueye@exemple.test",
    firstName: "Khady",
    lastName: "Gueye",
    phone: "+221 77 512 34 09",
    type: "student",
    stage: "Élève actif",
    tags: ["Tiède"],
    score: 64,
    daysAgo: 33,
  },
  {
    email: "abdoulaye.cisse@exemple.test",
    firstName: "Abdoulaye",
    lastName: "Cissé",
    phone: "+221 77 512 34 10",
    type: "prospect",
    stage: "Nouveau",
    tags: [],
    score: 5,
    source: "Formulaire de contact",
    daysAgo: 2,
  },
  {
    email: "ndeye.faye@exemple.test",
    firstName: "Ndèye",
    lastName: "Faye",
    phone: "+221 77 512 34 11",
    type: "prospect",
    stage: "Nouveau",
    tags: ["Froid"],
    score: 18,
    daysAgo: 13,
  },
  {
    email: "sophie.martin@exemple.test",
    firstName: "Sophie",
    lastName: "Martin",
    phone: "+33 6 12 34 56 78",
    type: "client",
    stage: "Client",
    tags: ["Chaud"],
    score: 91,
    notes: "Cliente à distance (Paris). Préfère les visios le matin.",
    daysAgo: 55,
  },
  {
    email: "yacine.benali@exemple.test",
    firstName: "Yacine",
    lastName: "Benali",
    phone: "+212 6 61 23 45 67",
    type: "prospect",
    stage: "Contacté",
    tags: ["Tiède"],
    score: 47,
    source: "Webinaire",
    daysAgo: 27,
  },
  {
    email: "mamadou.sy@exemple.test",
    firstName: "Mamadou",
    lastName: "Sy",
    phone: "+221 77 512 34 14",
    type: "student",
    stage: "Élève actif",
    tags: ["Froid"],
    score: 39,
    daysAgo: 44,
  },
  {
    email: "aissatou.kane@exemple.test",
    firstName: "Aïssatou",
    lastName: "Kane",
    phone: "+221 77 512 34 15",
    type: "prospect",
    stage: "Qualifié",
    tags: ["Chaud", "Tiède"],
    score: 79,
    notes: "Deux entretiens passés. Décision attendue sous dix jours.",
    source: "Quiz en ligne",
    daysAgo: 9,
  },
];

type Auth = typeof import("@/lib/auth").auth;

async function findUserByEmail(email: string): Promise<{ id: string; name: string } | null> {
  const [row] = await db.select({ id: user.id, name: user.name }).from(user).where(eq(user.email, email)).limit(1);
  return row ?? null;
}

/** Inscription BetterAuth (mot de passe haché comme en production) ; idempotent. */
async function findOrCreateUser(auth: Auth, account: (typeof ACCOUNTS)[number]): Promise<{ id: string; name: string }> {
  const existing = await findUserByEmail(account.email);
  if (existing) return existing;

  try {
    const created = await auth.api.signUpEmail({
      body: { email: account.email, password: PASSWORD, name: account.name },
    });
    return { id: created.user.id, name: created.user.name };
  } catch (error) {
    // Deux exécutions simultanées : l'utilisateur a été créé entre-temps.
    const raced = await findUserByEmail(account.email);
    if (raced) return raced;
    throw error;
  }
}

async function ensureMembership(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void> {
  const [existing] = await db
    .select({ id: member.id, role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, workspaceId), eq(member.userId, userId)))
    .limit(1);
  if (existing) {
    if (existing.role !== role) await db.update(member).set({ role }).where(eq(member.id, existing.id));
    return;
  }
  await db.insert(member).values({ organizationId: workspaceId, userId, role, createdAt: new Date() });
}

async function ensureSources(workspaceId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ id: sources.id, name: sources.name })
    .from(sources)
    .where(eq(sources.workspaceId, workspaceId));
  const byName = new Map(rows.map((row) => [row.name, row.id]));
  for (const source of EXTRA_SOURCES) {
    if (byName.has(source.name)) continue;
    const [created] = await db
      .insert(sources)
      .values({ workspaceId, name: source.name, type: source.type })
      .returning({ id: sources.id });
    if (created) byName.set(source.name, created.id);
  }
  return byName;
}

function contactCreatedAt(daysAgo: number, index: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(8 + ((index * 3) % 9), (index * 7) % 60, 0, 0);
  return date;
}

/** Décale l'historique d'une journée pour rester cohérent avec la date de création. */
async function alignInteractionDates(contactId: string, createdAt: Date): Promise<void> {
  const rows = await db
    .select({ id: interactions.id })
    .from(interactions)
    .where(eq(interactions.contactId, contactId))
    .orderBy(asc(interactions.createdAt), asc(interactions.id));
  let offset = 2;
  for (const row of rows) {
    const at = new Date(createdAt.getTime() + offset * 3_600_000);
    await db.update(interactions).set({ createdAt: at }).where(eq(interactions.id, row.id));
    offset += 26;
  }
}

type SeedContext = {
  ctx: WorkspaceContext;
  stages: { id: string; name: string }[];
  tagIds: Map<string, string>;
  sourceIds: Map<string, string>;
};

async function seedContact(data: SeedContact, index: number, seed: SeedContext): Promise<boolean> {
  const [existing] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.workspaceId, seed.ctx.workspaceId), eq(contacts.email, data.email)))
    .limit(1);
  if (existing) return false;

  const firstStage = seed.stages[0];
  const targetIndex = seed.stages.findIndex((stage) => stage.name === data.stage);
  if (!firstStage || targetIndex < 0) throw new Error(`Étape « ${data.stage} » introuvable`);

  const created = await createContact(seed.ctx, {
    email: data.email,
    firstName: data.firstName,
    lastName: data.lastName,
    phone: data.phone,
    type: data.type,
    pipelineStageId: firstStage.id,
  });
  if (!created.success) throw new Error(`Création de ${data.email} : ${created.code}`);

  for (let step = 1; step <= targetIndex; step += 1) {
    const target = seed.stages[step];
    if (!target) throw new Error("Étape cible absente");
    const moved = await changeContactStage(seed.ctx, created.data.id, target.id);
    if (!moved.success) throw new Error(`Déplacement de ${data.email} : ${moved.code}`);
  }

  for (const tagName of data.tags) {
    const tagId = seed.tagIds.get(tagName);
    if (tagId) await addTagToContact(seed.ctx, created.data.id, tagId);
  }

  if (data.notes) await updateContactNotes(seed.ctx, created.data.id, data.notes);

  const createdAt = contactCreatedAt(data.daysAgo, index);
  const sourceId = data.source ? seed.sourceIds.get(data.source) : undefined;
  await db
    .update(contacts)
    .set({ createdAt, leadScore: data.score, ...(sourceId ? { sourceId } : {}) })
    .where(and(eq(contacts.workspaceId, seed.ctx.workspaceId), eq(contacts.id, created.data.id)));
  await alignInteractionDates(created.data.id, createdAt);

  return true;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") throw new Error("seed refusé en production");
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL manquant (npm run db:seed charge .env)");
  const databaseName = new URL(databaseUrl).pathname.replace(/^\//, "");
  if (/prod/i.test(databaseName)) throw new Error(`base « ${databaseName} » : seed refusé`);

  // BetterAuth lit AUTH_SIGNUP_ENABLED à l'initialisation du module.
  process.env.AUTH_SIGNUP_ENABLED = "true";
  const { auth } = await import("@/lib/auth");

  const created: { email: string; role: WorkspaceRole }[] = [];
  const adminAccount = ACCOUNTS[0];
  const admin = await findOrCreateUser(auth, adminAccount);

  const [previousMembership] = await db
    .select({ id: member.id })
    .from(member)
    .where(eq(member.userId, admin.id))
    .limit(1);
  const { workspaceId } = await ensureWorkspace(admin);
  if (!previousMembership) {
    await db.update(organization).set({ name: WORKSPACE_NAME }).where(eq(organization.id, workspaceId));
  }

  for (const account of ACCOUNTS) {
    const accountUser = account.email === adminAccount.email ? admin : await findOrCreateUser(auth, account);
    await ensureMembership(workspaceId, accountUser.id, account.role);
    created.push({ email: account.email, role: account.role });
  }

  const ctx: WorkspaceContext = { userId: admin.id, workspaceId, role: "admin" };
  const stageRows = await db
    .select({ id: pipelineStages.id, name: pipelineStages.name })
    .from(pipelineStages)
    .where(eq(pipelineStages.workspaceId, workspaceId))
    .orderBy(asc(pipelineStages.position));
  const tagRows = await db.select({ id: tags.id, name: tags.name }).from(tags).where(eq(tags.workspaceId, workspaceId));
  const sourceIds = await ensureSources(workspaceId);

  const seed: SeedContext = {
    ctx,
    stages: stageRows,
    tagIds: new Map(tagRows.map((tag) => [tag.name, tag.id])),
    sourceIds,
  };

  let inserted = 0;
  let skipped = 0;
  for (const [index, data] of SEED_CONTACTS.entries()) {
    if (await seedContact(data, index, seed)) inserted += 1;
    else skipped += 1;
  }

  const counts = await db
    .select({ stage: pipelineStages.name, total: db.$count(contacts, eq(contacts.pipelineStageId, pipelineStages.id)) })
    .from(pipelineStages)
    .where(eq(pipelineStages.workspaceId, workspaceId))
    .orderBy(asc(pipelineStages.position));

  const [workspace] = await db
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, workspaceId))
    .limit(1);

  console.log(`\nBase : ${databaseName}`);
  console.log(`Workspace : ${workspace?.name ?? WORKSPACE_NAME} (${workspaceId})`);
  console.log(`Contacts : ${inserted} créés, ${skipped} déjà présents`);
  console.log(`Colonnes : ${counts.map((row) => `${row.stage} ${row.total}`).join(" · ")}`);
  console.log(`\nComptes (mot de passe : ${PASSWORD})`);
  for (const account of created) console.log(`  ${account.role.padEnd(7)} ${account.email}`);
  console.log("");
}

async function run(): Promise<void> {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}

void run();
