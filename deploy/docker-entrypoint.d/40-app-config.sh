#!/bin/sh
# Writes the runtime settings the bundle reads (window.__APP_CONFIG__, src/lib/runtimeConfig.ts)
# before nginx starts, so one image serves every mode without a rebuild.
set -eu

lower_trimmed() {
  printf %s "$1" | tr '[:upper:]' '[:lower:]' | sed 's/^[[:space:]]*//;s/[[:space:]]*$//'
}

bug_mode=$(lower_trimmed "${APP_BUG_MODE:-}")
case "$bug_mode" in
  true|on|yes|1) bug_mode=on ;;
  false|off|no|0|'') bug_mode= ;;
  *)
    echo "APP_BUG_MODE must be true/false/on/off/yes/no/1/0, got: ${APP_BUG_MODE}" >&2
    exit 1
    ;;
esac

if [ -n "$bug_mode" ] && [ "$(lower_trimmed "${APP_DEPLOYMENT:-}")" = production ]; then
  echo "APP_BUG_MODE must be off in production: it plants defects for training" >&2
  exit 1
fi

if [ -n "$bug_mode" ]; then
  echo "Bug mode is ON: planted defects are active (training only)" >&2
  mode='"training"'
else
  mode=null
fi
printf 'window.__APP_CONFIG__ = { mode: %s };\n' "$mode" > /usr/share/nginx/html/config.js
