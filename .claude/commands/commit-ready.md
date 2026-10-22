---
description: Prépare un commit structuré (Conventional Commits) — ne commit jamais automatiquement
---

# /commit-ready

## Ce que Claude doit faire
1. Exécuter `git status` et `git diff` pour voir les changements réels
2. Si les changements couvrent **plusieurs sujets sans rapport** (ex: une feature + un fix de config
   non lié), le signaler et **refuser de proposer un seul commit** — proposer de scinder en plusieurs commits
3. Rédiger un message au format Conventional Commits :
   ```
   <type>(<scope>): <description courte>

   <corps optionnel : pourquoi, pas seulement quoi>
   ```
   Types autorisés : `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`
4. Afficher le message proposé et la liste des fichiers concernés
5. **Attendre une confirmation explicite** de l'utilisateur avant d'exécuter quoi que ce soit
6. Une fois confirmé, exécuter `git add` sur les fichiers concernés uniquement, puis `git commit -m "..."`

## Contraintes strictes
- **Ne jamais exécuter `git commit` sans confirmation explicite préalable**, même si le message semble évident
- **Ne jamais** utiliser `git add .` si le diff contient des changements non liés au commit proposé
- **Ne jamais** utiliser `git push --force` sous aucun prétexte
- Si l'utilisateur demande explicitement de commit "tout, sans réfléchir", rappeler poliment la règle
  de scission des changements mixtes et redemander confirmation
