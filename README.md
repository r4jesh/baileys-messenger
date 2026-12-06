# WABaileys (multi-account WhatsApp messenger)

Pieces: Cloudflare Worker (+ web panel) <-> Baileys relay (Termux) <-> Android app

## 1. Termux setup (once)
pkg update -y && pkg upgrade -y
pkg install -y nodejs-lts git unzip tmux
termux-setup-storage

## 2. Unpack and install
cd ~
unzip -o ~/storage/downloads/baileys-messenger.zip
cd baileys-messenger
npm install
# if npm install fails: pkg install -y python make clang && npm install

## 3. Configure
cp .env.example .env
nano .env          # WORKER_URL, RELAY_KEY, DEFAULT_CC

## 4. Run (keeps running, restarts on crash)
tmux new -s wa
bash start.sh
# detach: Ctrl+b then d    reattach: tmux attach -t wa    stop: tmux kill-session -t wa

## 5. Auto-start on boot (needs the Termux:Boot app)
mkdir -p ~/.termux/boot
cat > ~/.termux/boot/wa.sh <<'EOT'
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
tmux new -d -s wa 'bash ~/baileys-messenger/start.sh'
EOT
chmod +x ~/.termux/boot/wa.sh

## 6. Update later
cd ~ && unzip -o ~/storage/downloads/baileys-messenger.zip && cd baileys-messenger && npm install
# .env and auth/ are not in the zip, so they are kept

## Worker deploy
Option A (dashboard, no wrangler): see below.
 1. D1: create database "wa-messenger", open its Console, run worker/schema.sql
 2. Workers: create a Worker, paste worker/worker.bundle.js, deploy
 3. Worker > Settings > Bindings: add D1 binding, name DB -> wa-messenger
 4. Worker > Settings > Variables and secrets: add secrets APP_KEY and RELAY_KEY
Option B (wrangler, from a PC or Termux; may not install in Termux):
 npm install -g wrangler
 export CLOUDFLARE_API_TOKEN=...   CLOUDFLARE_ACCOUNT_ID=...
 cd worker
 wrangler d1 create wa-messenger          # put database_id in wrangler.toml
 wrangler d1 execute wa-messenger --remote --file=schema.sql
 wrangler secret put APP_KEY
 wrangler secret put RELAY_KEY
 wrangler deploy

## Android app
Android Studio > new Empty Activity (package com.example.messenger), replace MainActivity.kt
with android/MainActivity.kt, add <uses-permission android:name="android.permission.INTERNET"/>.

## Update v3: photos/files + per-number chats (existing install)
1. Cloudflare dashboard > Storage & Databases > KV > Create namespace "wa-media".
2. Worker > Settings > Bindings: add KV namespace binding, name MEDIA -> wa-media.
   (If you deploy with GitHub/wrangler instead: put the namespace id in worker/wrangler.toml.)
3. D1 console: run worker/migration-002-media.sql ONCE (it only adds columns, no data is lost).
   Do NOT run schema.sql again, it drops tables.
4. Deploy the new worker (paste worker/worker.bundle.js, or push to GitHub).
5. Relay phone (Termux): replace index.js, then restart:  tmux kill-session -t wa ; tmux new -s wa 'bash ~/baileys-messenger/start.sh'
6. Build/install the new APK (GitHub Actions > Build Android APK).
Notes: files are stored in KV for 30 days, max 25 MB each (app limits uploads to 20 MB).
