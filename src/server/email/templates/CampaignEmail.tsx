/**
 * Mise en page unique des Campagnes (ADR 008 §13) : nom, couleur et logo du Profil de marque, 600 px, polices sûres,
 * clair et sombre. Tout le texte est échappé par React (aucun `dangerouslySetInnerHTML`). Le pied de page légal est
 * ajouté PAR LA MISE EN PAGE, jamais par un bloc : le contenu ne peut ni le retirer ni le masquer.
 */
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

import { resolveFirstName } from "@/lib/email-variables";
import { brandHex } from "@/server/email/brand-palette";
import { type EmailBlock, type EmailContent, type EmailSpan, safeHttpUrl } from "@/server/schemas/email-content";

export type CampaignEmailProps = {
  content: EmailContent;
  previewText: string | null;
  firstName: string | null;
  brand: { displayName: string; color: string; logoUrl: string | null };
  legal: { name: string; address: string };
  /** Raison de la réception (« Vous recevez cet e-mail car… »). */
  receptionReason: string;
  unsubscribeUrl: string;
  isTest: boolean;
  /** Mention du suivi des clics dans le pied de page. */
  tracksClicks: boolean;
};

const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/**
 * Textes affichés des empans : quand la variable prénom est vide, l'espace finale de l'empan précédent est retirée si
 * l'empan suivant commence par `,` ou `.` (« Bonjour {prénom}, » devient « Bonjour, », jamais « Bonjour , »).
 * Même règle que `cleanPunctuation` pour le texte brut.
 */
function displayTexts(spans: EmailSpan[], name: string): string[] {
  const texts = spans.map((span) => ("variable" in span ? name : span.text));
  if (name !== "") return texts;
  spans.forEach((span, index) => {
    const next = spans[index + 1];
    const previous = texts[index - 1];
    if (!("variable" in span) || index === 0 || previous === undefined) return;
    if (next && !("variable" in next) && /^[,.]/.test(next.text)) texts[index - 1] = previous.replace(/[ \t]+$/, "");
  });
  return texts;
}

function Spans({
  spans,
  firstName,
  fallback,
  accent,
}: {
  spans: EmailSpan[];
  firstName: string | null;
  fallback: string;
  accent: string;
}) {
  const texts = displayTexts(spans, resolveFirstName(firstName, fallback));
  return (
    <>
      {spans.map((span, index) => {
        // biome-ignore lint/suspicious/noArrayIndexKey: empans statiques d'un document figé, jamais réordonnés
        const key = `${index}`;
        const display = texts[index] ?? "";
        if ("variable" in span) return <span key={key}>{display}</span>;
        const href = span.href ? safeHttpUrl(span.href) : null; // défense en profondeur : ignoré s'il n'est pas http(s)
        let node = <>{display}</>;
        if (span.bold) node = <strong>{node}</strong>;
        if (span.italic) node = <em>{node}</em>;
        return href ? (
          <Link key={key} href={href} style={{ color: accent, textDecoration: "underline" }}>
            {node}
          </Link>
        ) : (
          <span key={key}>{node}</span>
        );
      })}
    </>
  );
}

function Block({ block, props, accent }: { block: EmailBlock; props: CampaignEmailProps; accent: string }) {
  const { firstName, content, brand } = props;
  const fallback = content.firstNameFallback;
  switch (block.type) {
    case "heading":
      return (
        <Heading as="h2" style={{ fontSize: "22px", lineHeight: "1.3", margin: "24px 0 8px", color: accent }}>
          {block.text}
        </Heading>
      );
    case "text":
      return (
        <>
          {block.items.map((item, index) =>
            item.kind === "paragraph" ? (
              <Text key={`${block.id}-${index}`} style={{ fontSize: "16px", lineHeight: "1.6", margin: "0 0 14px" }}>
                <Spans spans={item.spans} firstName={firstName} fallback={fallback} accent={accent} />
              </Text>
            ) : (
              <ul
                key={`${block.id}-${index}`}
                style={{ fontSize: "16px", lineHeight: "1.6", margin: "0 0 14px", paddingLeft: "22px" }}
              >
                {item.items.map((spans, itemIndex) => (
                  <li key={`${block.id}-${index}-${itemIndex}`}>
                    <Spans spans={spans} firstName={firstName} fallback={fallback} accent={accent} />
                  </li>
                ))}
              </ul>
            ),
          )}
        </>
      );
    case "button": {
      const href = safeHttpUrl(block.url);
      if (!href) return null;
      return (
        <Section style={{ margin: "20px 0" }}>
          <Button
            href={href}
            style={{
              backgroundColor: accent,
              color: "#ffffff",
              padding: "12px 22px",
              borderRadius: "6px",
              fontWeight: 600,
              fontSize: "16px",
              textDecoration: "none",
            }}
          >
            {block.label}
          </Button>
        </Section>
      );
    }
    case "divider":
      return <Hr style={{ borderColor: "#d9d9d9", margin: "24px 0" }} />;
    case "logo":
      return brand.logoUrl ? (
        <Section style={{ margin: "8px 0 16px" }}>
          <Img src={brand.logoUrl} alt={brand.displayName} height="48" style={{ maxHeight: "48px", width: "auto" }} />
        </Section>
      ) : null;
  }
}

export function CampaignEmail(props: CampaignEmailProps) {
  const { content, previewText, brand, legal, receptionReason, unsubscribeUrl, tracksClicks } = props;
  const { accent, soft } = brandHex(brand.color);
  return (
    <Html lang="fr">
      <Head>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
      </Head>
      {previewText ? <Preview>{previewText}</Preview> : null}
      <Body style={{ margin: 0, padding: "24px 12px", backgroundColor: "#f4f4f5", fontFamily: FONT, color: "#1a1a1a" }}>
        <Container
          style={{
            maxWidth: "600px",
            width: "100%",
            backgroundColor: "#ffffff",
            borderRadius: "8px",
            padding: "28px 32px",
          }}
        >
          {props.isTest ? (
            <Text
              style={{
                backgroundColor: soft,
                color: accent,
                padding: "6px 10px",
                borderRadius: "4px",
                fontSize: "13px",
                margin: "0 0 16px",
              }}
            >
              E-mail de test : aucune désinscription n&apos;est enregistrée.
            </Text>
          ) : null}
          <Text style={{ fontSize: "14px", fontWeight: 700, color: accent, margin: "0 0 8px" }}>
            {brand.displayName}
          </Text>
          {content.blocks.map((block) => (
            <Block key={block.id} block={block} props={props} accent={accent} />
          ))}
          {/* Pied de page légal : ajouté par la mise en page, non supprimable par le contenu */}
          <Hr style={{ borderColor: "#d9d9d9", margin: "32px 0 16px" }} />
          <Text style={{ fontSize: "12px", lineHeight: "1.5", color: "#6b6b6b", margin: "0 0 8px" }}>
            {receptionReason}
          </Text>
          {tracksClicks ? (
            <Text style={{ fontSize: "12px", lineHeight: "1.5", color: "#6b6b6b", margin: "0 0 8px" }}>
              Les clics sur les liens de cet e-mail sont comptabilisés.
            </Text>
          ) : null}
          <Text style={{ fontSize: "12px", lineHeight: "1.5", color: "#6b6b6b", margin: "0 0 8px" }}>
            {legal.name}, {legal.address}
          </Text>
          <Text style={{ fontSize: "12px", lineHeight: "1.5", margin: 0 }}>
            <Link href={unsubscribeUrl} style={{ color: "#6b6b6b", textDecoration: "underline" }}>
              Me désinscrire
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
