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

block() {
  echo "❌ Commande bloquée par pre-tool-call.sh : $1" >&2
  echo "   Si c'est intentionnel, demande à l'utilisateur de l'exécuter lui-même, en dehors de Claude Code." >&2
  exit 2
}

# Le texte d'un heredoc qui ÉCRIT un fichier (`cat > fichier <<EOF`, `tee fichier <<EOF`) n'est pas une commande
# exécutée : on le retire avant l'analyse. Révision du 2026-12-10 (voir docs/JOURNAL.md) : l'ancienne version bloquait
# un simple texte qui citait une commande interdite. Un heredoc envoyé à un interpréteur (python, node, bash, psql…)
# est du code exécuté : il reste analysé (fail secure).
strip_heredocs() {
  awk '
    !inside && /<<-?[ ]*[\047"]?[A-Za-z_][A-Za-z0-9_]*[\047"]?/ {
      line = $0
      if (line !~ /^[ \t]*(cat|tee)([ \t]|$)/ || line ~ /\|/) { print; next }
      match(line, /<<-?[ ]*[\047"]?[A-Za-z_][A-Za-z0-9_]*/)
      tag = substr(line, RSTART, RLENGTH); sub(/^<<-?[ ]*[\047"]?/, "", tag)
      print; inside = 1; next
    }
    inside { if ($0 ~ "^[ \t]*" tag "[ \t]*$") { inside = 0; print } ; next }
    { print }
  '
}
exec_cmd=$(printf '%s\n' "$cmd" | strip_heredocs)

# 1. Commandes destructrices, bloquées où qu'elles apparaissent dans ce qui est exécuté
ALWAYS_BLOCKED=(
  "rm -rf /"
  "drizzle-kit push"
  "compose down -v"
  "compose down --volumes"
  "--force-reset"
  "git push --force"
  "git push -f"
)
for pattern in "${ALWAYS_BLOCKED[@]}"; do
  if printf '%s' "$exec_cmd" | grep -qiF -- "$pattern"; then
    block "contient '$pattern'"
  fi
done

# 2. SQL destructeur : bloqué seulement quand la commande l'envoie réellement à une base
#    (client SQL, docker exec vers un client, drizzle-kit, ou script Node/tsx inline). Un SQL de ce type cité dans un
#    texte, un grep ou un fichier de documentation n'est plus bloqué.
SQL_PATTERNS=("DROP TABLE" "DROP DATABASE" "DELETE FROM" "TRUNCATE")
SQL_RUNNERS='(psql|pgcli|pg_restore|mysql|sqlite3|drizzle-kit|node[[:space:]]+(-e|--eval|-p)|tsx[[:space:]]+-e|npx[[:space:]]+tsx[[:space:]]+-e|python3?[[:space:]]+(-c|-[[:space:]]*<<))'
if printf '%s' "$exec_cmd" | grep -qiE -- "$SQL_RUNNERS"; then
  for pattern in "${SQL_PATTERNS[@]}"; do
    if printf '%s' "$exec_cmd" | grep -qiF -- "$pattern"; then
      block "SQL destructeur ('$pattern') envoyé à une base"
    fi
  done
fi

exit 0
