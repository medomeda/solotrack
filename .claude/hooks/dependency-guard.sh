#!/usr/bin/env bash
# Hook PreToolUse (matcher : Bash) — contrôle les installations de paquets npm.
#
# Détecte : npm install|i|add, pnpm add|install, yarn add, bun add|install.
#   - Paquets problématiques (abandonnés, modules natifs Node) -> BLOQUÉ (exit 2)
#   - Alternatives natives / paquets lourds                     -> demande de confirmation à l'utilisateur
#   - Tout le reste                                             -> silencieux, autorisé
#
# Entrée : JSON Claude Code sur stdin. Lecture : jq si disponible, sinon Node.
# Modifier les listes ci-dessous (fonction check_pkg) pour adapter à ton projet.

set -f   # désactive le globbing lors du découpage des mots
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

[ -z "$cmd" ] && exit 0

BLOCKED=""
WARNED=""

add_blocked() { BLOCKED="${BLOCKED}${BLOCKED:+ | }$1"; }
add_warned()  { WARNED="${WARNED}${WARNED:+ | }$1"; }

check_pkg() {
  case "$1" in
    # --- Bloqués : abandonnés ou modules natifs Node ---
    node-sass)   add_blocked "node-sass est déprécié — utilise 'sass'" ;;
    fibers)      add_blocked "fibers est incompatible avec Node 16+" ;;
    crypto|path|querystring)
                 add_blocked "$1 est un module natif Node.js — ne pas l'installer via npm" ;;
    # --- Alternatives natives ou plus légères ---
    moment)      add_warned "moment est lourd et en maintenance — préfère date-fns ou dayjs" ;;
    moment-timezone) add_warned "moment-timezone est très lourd — préfère date-fns-tz" ;;
    lodash)      add_warned "lodash est souvent inutile en ES2022+ — préfère le natif ou lodash-es" ;;
    underscore)  add_warned "underscore — préfère les fonctions natives" ;;
    request)     add_warned "request est déprécié — utilise fetch natif" ;;
    node-fetch|isomorphic-fetch)
                 add_warned "$1 est inutile : fetch est natif (Node 18+, Next.js)" ;;
    uuid)        add_warned "uuid — préfère crypto.randomUUID() natif" ;;
    left-pad)    add_warned "left-pad — préfère String.prototype.padStart()" ;;
    classnames)  add_warned "classnames — préfère clsx + tailwind-merge (déjà utilisés avec shadcn/ui)" ;;
    sprintf-js)  add_warned "sprintf-js — préfère les template literals" ;;
    # --- Paquets lourds : confirmer que c'est nécessaire ---
    puppeteer)   add_warned "puppeteer est très lourd (Chromium inclus ~300 Mo) — confirme que c'est nécessaire" ;;
    pdfmake)     add_warned "pdfmake est lourd (~1,5 Mo) — confirme que c'est nécessaire" ;;
    docx|xlsx)   add_warned "$1 est lourd (plusieurs centaines de Ko) — confirme que c'est nécessaire" ;;
    ffmpeg-static) add_warned "ffmpeg-static est lourd (~50 Mo) — confirme que c'est nécessaire" ;;
  esac
}

# Découpe la commande sur && || ; | et examine chaque segment séparément
while IFS= read -r segment || [ -n "$segment" ]; do
  if printf '%s' "$segment" | grep -Eq '^[[:space:]]*(npm|pnpm|yarn|bun)[[:space:]]+(install|i|add)([[:space:]]|$)'; then
    rest=$(printf '%s' "$segment" | sed -E 's/^[[:space:]]*(npm|pnpm|yarn|bun)[[:space:]]+(install|i|add)[[:space:]]*//')
    for tok in $rest; do
      case "$tok" in
        -*|.*|/*|git*|http*|file:*|npm:*) continue ;;
      esac
      # Ne garde que les caractères valides dans un nom de paquet (évite toute injection dans le message)
      tok=$(printf '%s' "$tok" | tr -cd 'A-Za-z0-9@/._~-')
      [ -z "$tok" ] && continue
      # Retire le suffixe de version : pkg@1.2.3 -> pkg ; @scope/pkg@1 -> @scope/pkg
      if [ "${tok:0:1}" = "@" ]; then
        rest_tok="${tok:1}"
        name="@${rest_tok%@*}"
      else
        name="${tok%@*}"
      fi
      check_pkg "$name"
    done
  fi
done < <(printf '%s\n' "$cmd" | sed -E 's/(&&|\|\||;|\|)/\n/g')

if [ -n "$BLOCKED" ]; then
  echo "⛔ dependency-guard : installation bloquée — $BLOCKED" >&2
  echo "   Installe l'alternative recommandée, ou demande à l'utilisateur de lancer cette installation lui-même." >&2
  exit 2
fi

if [ -n "$WARNED" ]; then
  # Demande de confirmation à l'utilisateur (permissionDecision: ask)
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"dependency-guard : %s"}}\n' "$WARNED"
fi

exit 0
