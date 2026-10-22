#!/usr/bin/env bash
# Hook PreToolUse (matcher : Bash) — bloque les commandes destructrices avant exécution.
#
# Entrée  : JSON Claude Code sur stdin, ex. {"tool_name":"Bash","tool_input":{"command":"..."}}
# Sortie  : exit 2 = commande BLOQUÉE (le message stderr est renvoyé à Claude)
#           exit 0 = commande autorisée
# Lecture du JSON : jq si disponible, sinon Node (toujours présent dans un projet Next.js).

input=$(cat)

if command -v jq >/dev/null 2>&1; then
  cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null)
else
  cmd=$(printf '%s' "$input" | node -e '
    let s = "";
    process.stdin.on("data", d => s += d).on("end", () => {
      try { const j = JSON.parse(s); process.stdout.write((j.tool_input && j.tool_input.command) || ""); }
      catch (e) {}
    });' 2>/dev/null)
fi

BLOCKED_PATTERNS=(
  "rm -rf /"
  "drizzle-kit push"
  "compose down -v"
  "compose down --volumes"
  "--force-reset"
  "DROP TABLE"
  "DROP DATABASE"
  "DELETE FROM"
  "TRUNCATE"
  "git push --force"
  "git push -f"
)

for pattern in "${BLOCKED_PATTERNS[@]}"; do
  if printf '%s' "$cmd" | grep -qiF -- "$pattern"; then
    echo "❌ Commande bloquée par pre-tool-call.sh : contient '$pattern'" >&2
    echo "   Si c'est intentionnel, demande à l'utilisateur de l'exécuter lui-même, en dehors de Claude Code." >&2
    exit 2
  fi
done

exit 0
