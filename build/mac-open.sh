#!/bin/sh
# 서버가 꺼져 있으면 켜고, 화면을 연다.
here="$(cd "$(dirname "$0")/../Resources" && pwd)"
export TAVEUNI_DATA="${TAVEUNI_DATA:-$HOME/Library/Application Support/Taveuni}"
export TAVEUNI_OPEN="$here/../MacOS/open"
url="http://127.0.0.1:${TAVEUNI_PORT:-4317}/"
up() { curl -s --max-time 2 "$url" | grep -q 'content="Taveuni"'; }

if ! up; then
  mkdir -p "$TAVEUNI_DATA"
  nohup "$here/node" "$here/app/server.js" >"$TAVEUNI_DATA/server.log" 2>&1 &
  n=0
  until up; do
    n=$((n + 1))
    if [ "$n" -gt 90 ]; then
      osascript -e 'display alert "Taveuni를 켜지 못했습니다." message "자료 폴더의 server.log에 까닭이 적혀 있습니다."'
      exit 1
    fi
    sleep 0.5
  done
fi
[ -n "$TAVEUNI_QUIET" ] || [ "$1" = "--quiet" ] && exit 0
if [ -d "/Applications/Google Chrome.app" ]; then open -na "Google Chrome" --args --app="$url"; else open "$url"; fi
