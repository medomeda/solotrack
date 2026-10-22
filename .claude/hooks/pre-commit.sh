#!/usr/bin/env bash
# À installer comme hook git local (voir README section "Installation des hooks")
# Bloque un commit si Biome (lint + format) ou le type-check échouent.
# Biome : `npm run check` vérifie lint + format en lecture seule (ADR 002).

set -e

echo "🔍 pre-commit : biome (lint + format)..."
npm run check --silent

echo "🔍 pre-commit : type-check..."
npm run type-check --silent

echo "✅ pre-commit OK"
