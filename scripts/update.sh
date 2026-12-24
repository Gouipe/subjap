#!/usr/bin/env bash
set -euo pipefail

step() { printf '::subjap-step %s\n' "$1"; }
fail() { printf '::subjap-error %s\n' "$1"; exit 1; }

# Parse the entire function before Git can replace this file.
main() {
  cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
  [[ $(uname -s) == Linux && $EUID != 0 ]] || fail "La mise à jour nécessite un compte utilisateur Linux."
  [[ $(git branch --show-current) == master ]] || fail "La mise à jour nécessite la branche master."
  if [[ ${SUBJAP_INSTALL:-0} != 1 ]]; then
    step pull
    export GIT_TERMINAL_PROMPT=0
    git pull --ff-only origin master || fail "Récupération impossible. Vérifier la connexion et les changements locaux."
  fi

  # Record success only after npm ci so a failed installation can be retried.
  local stamp=node_modules/.subjap-deps fingerprint
  fingerprint="$(git hash-object package-lock.json) $(node -v)"
  if [[ ! -x node_modules/.bin/vite || ! -f $stamp || $(cat "$stamp") != "$fingerprint" ]]; then
    step deps
    npm ci --include=dev || fail "Installation des dépendances impossible."
    printf '%s\n' "$fingerprint" >"$stamp"
  fi
  step build
  npm run build || fail "La compilation de SubJap a échoué."
  node scripts/register-native-host.mjs "$(command -v git)" "$(command -v npm)" ||
    fail "Compilation réussie, mais l’enregistrement du bouton a échoué. Recharger l’extension manuellement."
  if [[ ${SUBJAP_INSTALL:-0} != 1 && ${SUBJAP_PROGRESS:-0} != 1 ]]; then
    echo "SubJap est à jour. Recharger l’extension puis les onglets vidéo."
  fi
}

main
