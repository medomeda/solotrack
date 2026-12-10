#!/usr/bin/env bash
# Rejoue les cas de .claude/hooks/pre-tool-call.cases.txt contre pre-tool-call.sh.
# Format d'une ligne : ATTENDU<TAB>commande (BLOCK ou ALLOW ; « \n » = retour à la ligne).
# Usage : bash .claude/hooks/test-pre-tool-call.sh   (sortie 1 si un cas ne donne pas le résultat attendu)
cd "$(dirname "$0")/../.." || exit 1
python3 - <<'PY'
import json, subprocess, sys
ok = bad = 0
for line in open(".claude/hooks/pre-tool-call.cases.txt", encoding="utf-8"):
    line = line.rstrip("\n")
    if not line:
        continue
    expected, cmd = line.split("\t", 1)
    cmd = cmd.replace("\\n", "\n")
    payload = json.dumps({"tool_name": "Bash", "tool_input": {"command": cmd}})
    r = subprocess.run(["bash", ".claude/hooks/pre-tool-call.sh"], input=payload, capture_output=True, text=True)
    got = "BLOCK" if r.returncode == 2 else "ALLOW"
    if got == expected:
        ok += 1
    else:
        bad += 1
        print(f"ÉCHEC attendu {expected}, obtenu {got} : {cmd[:80]!r}")
print(f"{ok} cas conformes, {bad} échec(s)")
sys.exit(1 if bad else 0)
PY
