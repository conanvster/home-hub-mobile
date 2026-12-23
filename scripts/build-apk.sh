#!/usr/bin/env bash
# Збірка APK: спершу тести екранів — якщо хоч один екран падає, збірка не стартує.
# Ті самі тести EAS ще раз запускає на своєму сервері (eas-build-post-install у package.json).
#
#   scripts/build-apk.sh            тести → EAS build (preview, APK) без очікування
# Змінні — лише латиницею.
set -euo pipefail
if [[ $# -gt 0 ]]; then
  echo "Використання: scripts/build-apk.sh   (без аргументів: тести екранів → EAS build preview)" >&2
  exit 2
fi
cd "$(dirname "$0")/.."
echo "▶ тести екранів…"
if ! npm run -s test:screens; then
  echo "✗ збірку зупинено: виправ падіння екранів вище" >&2
  exit 1
fi
echo "▶ EAS build…"
npx eas-cli build --platform android --profile preview --non-interactive --no-wait --json
