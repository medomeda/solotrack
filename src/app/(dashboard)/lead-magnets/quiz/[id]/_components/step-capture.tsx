"use client";

import { Plus, X } from "lucide-react";

import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { PublishIssue } from "@/lib/quiz-engine";
import { QUIZ_MAX_HEARD_FROM_OPTIONS, type QuizCapture, type QuizContent } from "@/server/schemas/quiz-content";

type StepCaptureProps = {
  content: QuizContent;
  update: (change: (content: QuizContent) => QuizContent) => void;
  isReadOnly: boolean;
  issues: readonly PublishIssue[];
};

/** Étape 4 : texte de l'écran de capture, consentement marketing, « Comment nous avez-vous connu ? ». */
export function StepCapture({ content, update, isReadOnly, issues }: StepCaptureProps) {
  const { capture } = content;
  const heardFrom = capture.heardFrom;

  function patchCapture(change: Partial<QuizCapture>) {
    update((current) => ({ ...current, capture: { ...current.capture, ...change } }));
  }

  function patchHeardFrom(change: Partial<QuizCapture["heardFrom"]>) {
    update((current) => ({
      ...current,
      capture: { ...current.capture, heardFrom: { ...current.capture.heardFrom, ...change } },
    }));
  }

  const consentIssue = issues.find((issue) => issue.code === "CONSENT_LABEL_EMPTY");
  const heardFromIssue = issues.find((issue) => issue.code === "HEARD_FROM_NO_OPTION");

  return (
    <div className="space-y-10">
      <Panel title="Capture" description="Avant le résultat, la répondante laisse son prénom et son e-mail">
        <div className="space-y-6">
          <div className="grid gap-1.5">
            <Label htmlFor="capture-text">Texte de l'écran de capture</Label>
            <Textarea
              id="capture-text"
              value={capture.text}
              onChange={(event) => patchCapture({ text: event.target.value })}
              maxLength={600}
              rows={3}
              disabled={isReadOnly}
              className="md:text-sm"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="capture-consent">Libellé du consentement marketing</Label>
            <Textarea
              id="capture-consent"
              value={capture.consentLabel}
              onChange={(event) => patchCapture({ consentLabel: event.target.value })}
              maxLength={400}
              rows={3}
              disabled={isReadOnly}
              aria-invalid={consentIssue ? true : undefined}
              aria-describedby="capture-consent-hint"
              className="md:text-sm"
            />
            <p
              id="capture-consent-hint"
              className={consentIssue ? "text-destructive text-xs" : "text-muted-foreground text-xs"}
            >
              {consentIssue
                ? consentIssue.message
                : "Case distincte, facultative et décochée à l'ouverture. Chaque modification publiée crée une nouvelle version du texte, tracée avec le consentement. Ne promettez pas l'envoi du résultat par e-mail."}
            </p>
          </div>
        </div>
      </Panel>

      <Panel
        title="« Comment nous avez-vous connu ? »"
        description="Question facultative, posée sur l'écran de capture"
      >
        <div className="space-y-5">
          <div className="flex items-start gap-2">
            <Checkbox
              id="heard-from-enabled"
              checked={heardFrom.enabled}
              disabled={isReadOnly}
              onCheckedChange={(checked) => patchHeardFrom({ enabled: checked === true })}
              className="mt-0.5 cursor-pointer"
            />
            <Label htmlFor="heard-from-enabled" className="cursor-pointer font-normal text-sm leading-5">
              Poser la question aux répondantes
            </Label>
          </div>

          {heardFrom.enabled ? (
            <fieldset className="space-y-3">
              <legend className="mb-2 font-medium text-sm">Choix proposés</legend>
              <ul className="space-y-2">
                {heardFrom.options.map((option, index) => (
                  // L'ordre des choix ne change qu'à l'ajout et à la suppression : l'index suffit comme clé
                  // biome-ignore lint/suspicious/noArrayIndexKey: les choix n'ont pas d'identifiant
                  <li key={index} className="flex items-center gap-2">
                    <Input
                      aria-label={`Choix ${index + 1}`}
                      value={option}
                      onChange={(event) =>
                        patchHeardFrom({
                          options: heardFrom.options.map((candidate, position) =>
                            position === index ? event.target.value : candidate,
                          ),
                        })
                      }
                      maxLength={60}
                      disabled={isReadOnly}
                      className="max-w-sm md:text-sm"
                    />
                    {!isReadOnly ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="cursor-pointer"
                        aria-label={`Supprimer le choix ${index + 1}`}
                        onClick={() =>
                          patchHeardFrom({ options: heardFrom.options.filter((_, position) => position !== index) })
                        }
                      >
                        <X />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {!isReadOnly && heardFrom.options.length < QUIZ_MAX_HEARD_FROM_OPTIONS ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => patchHeardFrom({ options: [...heardFrom.options, ""] })}
                >
                  <Plus />
                  Ajouter un choix
                </Button>
              ) : null}
              {heardFromIssue ? <p className="text-destructive text-xs">{heardFromIssue.message}</p> : null}
              <div className="flex items-start gap-2 pt-1">
                <Checkbox
                  id="heard-from-other"
                  checked={heardFrom.allowOther}
                  disabled={isReadOnly}
                  onCheckedChange={(checked) => patchHeardFrom({ allowOther: checked === true })}
                  className="mt-0.5 cursor-pointer"
                />
                <Label htmlFor="heard-from-other" className="cursor-pointer font-normal text-sm leading-5">
                  Proposer « Autre » avec une réponse libre
                </Label>
              </div>
            </fieldset>
          ) : null}
        </div>
      </Panel>
    </div>
  );
}
