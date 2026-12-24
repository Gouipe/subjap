#!/usr/bin/env bash
# Keep prompts separate from stdin when launched via curl | bash.
set -euo pipefail

fail() { printf '%s\n' "$*" >&2; exit 1; }

install_tools() {
  local -a packages=() command
  command -v git >/dev/null || packages+=(git)
  node -e 'process.exit(+process.versions.node.split(".")[0] >= 18 ? 0 : 1)' 2>/dev/null || packages+=(nodejs)
  command -v npm >/dev/null || packages+=(npm)
  (( ${#packages[@]} )) || return 0

  if command -v apt-get >/dev/null; then
    command=(apt-get install)
  elif command -v dnf >/dev/null; then
    command=(dnf install)
  elif command -v pacman >/dev/null; then
    command=(pacman -S --needed)
  else
    fail "Installer Git, Node.js (18 minimum) et npm, puis relancer la commande."
  fi
  command -v sudo >/dev/null || fail "Installation manuelle nécessaire : ${packages[*]}."
  read -r -p "Installer ${packages[*]} avec sudo ? [o/N] " answer </dev/tty || exit 1
  [[ $answer == [oOyY] ]] || fail "Installation annulée."
  if [[ ${command[0]} == apt-get ]]; then sudo apt-get update </dev/tty; fi
  sudo "${command[@]}" "${packages[@]}" </dev/tty
}

main() {
  [[ $(uname -s) == Linux ]] || fail "Ce script est réservé à Linux."
  (( EUID != 0 )) || fail "Relancer sans sudo depuis le compte qui utilise le navigateur."
  install_tools
  node -e 'process.exit(+process.versions.node.split(".")[0] >= 18 ? 0 : 1)' ||
    fail "Installer une version LTS récente de Node.js (18 minimum), puis relancer."
  command -v npm >/dev/null || fail "Installer npm puis relancer."

  local repo=https://github.com/Gouipe/subjap.git target=${SUBJAP_DIR:-"$HOME/SubJap"} url
  if [[ -e "$target/.git" ]]; then
    cd -- "$target"
    case "$(git remote get-url origin)" in
      "$repo"|"${repo%.git}"|git@github.com:Gouipe/subjap.git) ;;
      *) fail "Ce dépôt n’est pas celui de SubJap. Vérifier le dossier $target." ;;
    esac
    [[ $(git branch --show-current) == master ]] || fail "Le dépôt doit être sur master."
    git pull --ff-only origin master || fail "Mise à jour impossible. Vérifier le dépôt local et le réseau."
  else
    git clone --branch master "$repo" "$target" || fail "Clonage impossible. Vérifier le réseau et le dossier $target."
    cd -- "$target"
  fi

  if [[ ! -e .env.local && ! -L .env.local ]]; then
    read -r -p "Adresse du Worker (Entrée pour continuer sans IA) : " url </dev/tty || exit 1
    if [[ -n $url ]]; then
      [[ $url =~ ^https://[^[:space:]]+$ ]] || fail "Adresse HTTPS invalide. Relancer la commande."
      (umask 077; set -C; printf 'VITE_SUBJAP_AI_ENDPOINT=%s\n' "$url" >.env.local)
    fi
  fi

  SUBJAP_INSTALL=1 bash scripts/update.sh
  printf '\nSubJap est prêt dans %s/dist\n' "$PWD"
  printf '%s\n' 'Ouvrir chrome://extensions (Edge : edge://extensions).' \
    'Activer le Mode développeur, puis Charger l’extension non empaquetée et choisir le dossier dist.' \
    'Si ce dossier est déjà chargé, cliquer sur Recharger et actualiser les onglets vidéo.'
  if command -v xdg-open >/dev/null; then
    xdg-open "$PWD/dist" </dev/null >/dev/null 2>&1 || true
  fi
}

main
