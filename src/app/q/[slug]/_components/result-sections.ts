/** Listes de la page de résultat (fonction pure, testée sans navigateur). */
import type { QuizResultDetails } from "@/lib/quiz-engine";

export type ResultSection = { key: "strengths" | "improvements" | "recommendations"; title: string; items: string[] };

const SECTIONS = [
  { key: "strengths", title: "Vos forces" },
  { key: "improvements", title: "Vos axes de progrès" },
  { key: "recommendations", title: "Nos recommandations" },
] as const;

/** Sections à afficher, dans l'ordre forces, axes de progrès, recommandations ; une liste vide n'apparaît pas. */
export function resultSectionsOf(details: QuizResultDetails | null): ResultSection[] {
  if (!details) return [];
  return SECTIONS.flatMap(({ key, title }) => {
    const items = details[key].map((item) => item.trim()).filter((item) => item !== "");
    return items.length > 0 ? [{ key, title, items }] : [];
  });
}
