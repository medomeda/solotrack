"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Archive, ArchiveRestore, BarChart3, Copy, EyeOff, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { ConfirmDialog } from "@/components/lead-magnets/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Result } from "@/lib/result";
import {
  archiveQuizAction,
  deleteQuizAction,
  duplicateQuizAction,
  getQuizDeletionImpactAction,
  restoreQuizAction,
  unpublishQuizAction,
} from "@/server/actions/quizzes";
import type { QuizListItem } from "@/server/services/quizzes";

import { describeDeletionImpact, quizDisplayTitle } from "./quiz-list-helpers";

type PendingConfirm = "unpublish" | "archive" | null;

/** Menu d'actions d'un quiz de la liste ; les entrées dépendent du rôle et du statut. */
export function QuizRowActions({
  quiz,
  canWrite,
  canAdmin,
}: {
  quiz: QuizListItem;
  canWrite: boolean;
  canAdmin: boolean;
}) {
  const router = useRouter();
  const title = quizDisplayTitle(quiz.title);
  const [confirm, setConfirm] = useState<PendingConfirm>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteDescription, setDeleteDescription] = useState("Calcul de l'impact…");
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run<T>(action: () => Promise<Result<T>>, success: string): Promise<Result<T>> {
    setIsPending(true);
    setError(null);
    const result = await action();
    setIsPending(false);
    if (result.success) {
      toast.success(success);
      router.refresh();
    }
    return result;
  }

  async function duplicate() {
    const result = await run(() => duplicateQuizAction({ quizId: quiz.id }), "Quiz dupliqué en brouillon");
    if (result.success) router.push(`/lead-magnets/quiz/${result.data.id}`);
    else toast.error(result.error);
  }

  async function restore() {
    const result = await run(() => restoreQuizAction({ quizId: quiz.id }), "Quiz restauré en brouillon");
    if (!result.success) toast.error(result.error);
  }

  async function confirmLifecycle() {
    const isUnpublish = confirm === "unpublish";
    const result = await run(
      () => (isUnpublish ? unpublishQuizAction({ quizId: quiz.id }) : archiveQuizAction({ quizId: quiz.id })),
      isUnpublish ? "Quiz dépublié : le lien public est coupé" : "Quiz archivé",
    );
    if (result.success) setConfirm(null);
    else setError(result.error);
  }

  async function openDelete() {
    setError(null);
    setDeleteDescription("Calcul de l'impact…");
    setIsDeleteOpen(true);
    const impact = await getQuizDeletionImpactAction({ quizId: quiz.id });
    if (impact.success) setDeleteDescription(describeDeletionImpact(impact.data));
    else setError(impact.error);
  }

  async function confirmDelete() {
    const result = await run(() => deleteQuizAction({ quizId: quiz.id }), "Quiz supprimé");
    if (result.success) setIsDeleteOpen(false);
    else setError(result.error);
  }

  const isArchived = quiz.status === "archived";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="cursor-pointer" aria-label={`Actions sur ${title}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem asChild className="cursor-pointer">
            <Link href={`/lead-magnets/quiz/${quiz.id}`}>
              <Pencil />
              {canWrite && !isArchived ? "Modifier" : "Ouvrir"}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="cursor-pointer">
            <Link href={`/lead-magnets/quiz/${quiz.id}/statistiques`}>
              <BarChart3 />
              Statistiques
            </Link>
          </DropdownMenuItem>
          {canWrite ? (
            <DropdownMenuItem className="cursor-pointer" disabled={isPending} onSelect={() => void duplicate()}>
              <Copy />
              Dupliquer
            </DropdownMenuItem>
          ) : null}
          {canAdmin ? (
            <>
              <DropdownMenuSeparator />
              {quiz.status === "published" ? (
                <DropdownMenuItem className="cursor-pointer" onSelect={() => setConfirm("unpublish")}>
                  <EyeOff />
                  Dépublier
                </DropdownMenuItem>
              ) : null}
              {isArchived ? (
                <DropdownMenuItem className="cursor-pointer" disabled={isPending} onSelect={() => void restore()}>
                  <ArchiveRestore />
                  Restaurer
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem className="cursor-pointer" onSelect={() => setConfirm("archive")}>
                  <Archive />
                  Archiver
                </DropdownMenuItem>
              )}
              <DropdownMenuItem variant="destructive" className="cursor-pointer" onSelect={() => void openDelete()}>
                <Trash2 />
                Supprimer
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirm(null);
            setError(null);
          }
        }}
        title={confirm === "unpublish" ? `Dépublier « ${title} » ?` : `Archiver « ${title} » ?`}
        description={
          confirm === "unpublish"
            ? "Le lien public affichera « Ce quiz n'est pas disponible ». Les participations, les contacts et les statistiques sont conservés ; vous pourrez republier."
            : "Le quiz passe en lecture seule et son lien public est coupé. Les participations, les contacts et les statistiques sont conservés ; vous pourrez le restaurer."
        }
        confirmLabel={confirm === "unpublish" ? "Dépublier" : "Archiver"}
        isPending={isPending}
        errorMessage={error}
        onConfirm={() => void confirmLifecycle()}
      />

      <DeleteConfirmationDialog
        open={isDeleteOpen}
        onOpenChange={(open) => {
          setIsDeleteOpen(open);
          if (!open) setError(null);
        }}
        title={`Supprimer « ${title} » ?`}
        description={deleteDescription}
        confirmLabel="Supprimer définitivement"
        isPending={isPending}
        errorMessage={error}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}
