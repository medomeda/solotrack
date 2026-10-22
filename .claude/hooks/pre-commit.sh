#!/usr/bin/env bash
# À installer comme hook git local (voir README section "Installation des hooks")
# Bloque un commit si lint / types / format échouent.

set -e

echo "🔍 pre-commit : lint..."
npm run lint --silent

echo "🔍 pre-commit : type-check..."
npm run type-check --silent

echo "🔍 pre-commit : format check..."
npm run format:check --silent

echo "✅ pre-commit OK"
