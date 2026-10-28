import { cn } from "@/lib/utils";

/** Classes complètes pour que Tailwind les détecte ; teintes des jetons `--tag-*` (design system §3). */
const TINTS = [
  "bg-tag-brique-bg text-tag-brique-fg",
  "bg-tag-orange-bg text-tag-orange-fg",
  "bg-tag-ocre-bg text-tag-ocre-fg",
  "bg-tag-olive-bg text-tag-olive-fg",
  "bg-tag-menthe-bg text-tag-menthe-fg",
  "bg-tag-ardoise-bg text-tag-ardoise-fg",
  "bg-tag-bleu-bg text-tag-bleu-fg",
  "bg-tag-prune-bg text-tag-prune-fg",
] as const;

const SIZES = { md: "size-9 text-sm", lg: "size-16 text-2xl" } as const;

type ContactAvatarProps = {
  contact: { id: string; firstName: string | null; lastName: string | null; email: string };
  size?: keyof typeof SIZES;
  className?: string;
};

function getInitials({ firstName, lastName, email }: ContactAvatarProps["contact"]): string {
  const letters = [firstName, lastName].map((part) => part?.trim().charAt(0).toUpperCase() ?? "").join("");
  return letters || email.charAt(0).toUpperCase();
}

/** Pastille d'initiales ; la teinte découle de l'identifiant, donc reste la même d'un écran à l'autre. */
export function ContactAvatar({ contact, size = "md", className }: ContactAvatarProps) {
  const seed = [...contact.id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-heading font-semibold",
        SIZES[size],
        TINTS[seed % TINTS.length],
        className,
      )}
    >
      {getInitials(contact)}
    </span>
  );
}
