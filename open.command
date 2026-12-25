#!/bin/sh
# 맥에서 두 번 누르면 켜진다. Node 20 이상과 npm install이 먼저 필요하다.
cd "$(dirname "$0")" || exit 1
node server.js &
until curl -s -o /dev/null http://127.0.0.1:4317/; do sleep 0.5; done
open http://127.0.0.1:4317/
wait
