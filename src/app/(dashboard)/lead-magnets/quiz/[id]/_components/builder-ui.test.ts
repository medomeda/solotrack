import { describe, expect, it } from "vitest";

import type { PublishIssue } from "@/lib/quiz-engine";

import { captureTextForMode, DEFAULT_CAPTURE_TEXT_BY_MODE, focusIdForIssue, focusIds, plural } from "./builder-ui";

const issue = (partial: Pick<PublishIssue, "step" | "code"> & Partial<PublishIssue>): PublishIssue => ({
  message: "",
  ...partial,
});

describe("focusIdForIssue", () => {
  it("renvoie à l'élément précis de chaque étape", () => {
    expect(focusIdForIssue(issue({ step: "informations", code: "TITLE_EMPTY" }))).toBe(focusIds.title);
    expect(focusIdForIssue(issue({ step: "profils", code: "NO_PROFILE" }))).toBe(focusIds.addProfile);
    expect(focusIdForIssue(issue({ step: "profils", code: "PROFILE_NAME_EMPTY", profileId: "p1" }))).toBe(
      "profile-name-p1",
    );
    expect(
      focusIdForIssue(issue({ step: "questions", code: "ANSWER_WITHOUT_POINTS", questionId: "q1", answerId: "a1" })),
    ).toBe("answer-points-a1");
    expect(focusIdForIssue(issue({ step: "questions", code: "ANSWER_EMPTY", answerId: "a2" }))).toBe("answer-text-a2");
    expect(focusIdForIssue(issue({ step: "questions", code: "PROFILE_UNREACHABLE", profileId: "p2" }))).toBe(
      "profile-potential-p2",
    );
    expect(focusIdForIssue(issue({ step: "resultats", code: "CAPTURE_NOTHING_LOCKED", profileId: "p1" }))).toBe(
      focusIds.resultLists,
    );
  });

  it("renvoie au champ complémentaire concerné (extraFieldId)", () => {
    expect(focusIdForIssue(issue({ step: "capture", code: "EXTRA_FIELD_LABEL_EMPTY", extraFieldId: "f1" }))).toBe(
      "extra-field-label-f1",
    );
    expect(focusIdForIssue(issue({ step: "capture", code: "EXTRA_FIELD_TOO_FEW_OPTIONS", extraFieldId: "f1" }))).toBe(
      "extra-field-options-f1",
    );
    expect(focusIdForIssue(issue({ step: "capture", code: "EXTRA_FIELD_LABEL_EMPTY" }))).toBeNull();
  });
});

describe("plural", () => {
  it("accorde au singulier et au pluriel", () => {
    expect(plural(1, "profil")).toBe("1 profil");
    expect(plural(3, "réponse")).toBe("3 réponses");
  });
});

describe("captureTextForMode", () => {
  it("propose le texte du nouveau moment si le texte actuel est un texte par défaut", () => {
    const before = DEFAULT_CAPTURE_TEXT_BY_MODE.before_result;
    expect(captureTextForMode(before, "after_result_required")).toBe(
      DEFAULT_CAPTURE_TEXT_BY_MODE.after_result_required,
    );
    expect(captureTextForMode(DEFAULT_CAPTURE_TEXT_BY_MODE.after_result_optional, "before_result")).toBe(before);
  });

  it("ne remplace jamais un texte saisi par le coach", () => {
    expect(captureTextForMode("Mon texte à moi", "after_result_optional")).toBe("Mon texte à moi");
  });
});
