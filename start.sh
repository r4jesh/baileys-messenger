#!/usr/bin/env bash
# Starts the Baileys relay and restarts it if it stops. Works in Termux and on a PC.
cd "$(dirname "$0")"
[ -f .env ] || { echo "Missing .env  ->  cp .env.example .env  &&  nano .env"; exit 1; }
set -a; . ./.env; set +a
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock
while true; do
  node index.js
  echo "Relay stopped. Restarting in 5s (Ctrl+C to quit)..."
  sleep 5
done
