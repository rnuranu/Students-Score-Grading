#!/usr/bin/env bash
set -euo pipefail

# Pastikan Node.js 22 tersedia di PATH (berguna saat dijalankan via double-click Finder)
if [ -d "/Users/ranu-mac/.nvm/versions/node/v22.20.0/bin" ]; then
  export PATH="/Users/ranu-mac/.nvm/versions/node/v22.20.0/bin:$PATH"
elif [ -s "${HOME}/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1091
  source "${HOME}/.nvm/nvm.sh"
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/webapp"

if lsof -i :3001 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Aplikasi sudah berjalan di http://localhost:3001"
  open "http://localhost:3001"
  exit 0
fi

echo "Menyalakan Orek-Orekan Nilai Digital (SMAN 5)..."
echo "Tekan Ctrl+C di jendela terminal ini jika ingin menghentikan server."
echo ""

(sleep 1.5 && open "http://localhost:3001") &
exec npm start
