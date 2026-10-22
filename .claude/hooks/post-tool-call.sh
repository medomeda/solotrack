#!/usr/bin/env bash
# Rappels contextuels après création/modification de fichiers clés.

input=$(cat)
file=$(echo "$input" | grep -o '"file_path"[^,}]*' | sed 's/.*: *"//; s/"$//')

case "$file" in
  *schema.prisma)
    echo "💡 Rappel : n'oublie pas 'npx prisma generate' et 'npx prisma migrate dev' après modification du schéma." >&2
    ;;
  *server/actions/*)
    echo "💡 Rappel : vérifie que cette Server Action respecte .claude/rules/api-conventions.md (Result type, validation Zod, session)." >&2
    ;;
  *api/webhooks/stripe*)
    echo "💡 Rappel : vérifie que la signature Stripe est bien contrôlée avant tout traitement (skill stripe-patterns)." >&2
    ;;
  *docs/TASKS.md)
    echo "💡 Rappel : une tâche cochée doit avoir été réellement testée (voir agent qa)." >&2
    ;;
esac

exit 0
