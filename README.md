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

## Update v4: WhatsApp-style app, delete chats, ticks, online/typing, merged chats
1. D1 console: run worker/migration-004-chat-tools.sql ONCE (adds columns/tables, merges chats saved without +91, deletes nothing).
2. Deploy the new worker (paste worker/worker.bundle.js, or push to GitHub).
3. Relay phone (Termux): replace index.js, then restart:  tmux kill-session -t wa ; tmux new -s wa 'bash ~/baileys-messenger/start.sh'
4. Build/install the new APK (GitHub Actions > Build Android APK).
New: long-press a chat (or the menu inside a chat) to delete it; long-press a message to delete it (app only, WhatsApp itself is not changed).
Ticks: one grey = sent, two grey = delivered, two blue = read. Under the name: "online" / "typing..." (only if the person shows last-seen/online in their privacy settings).
Bare 10-digit numbers are treated as +91 (change DEFAULT_CC at the top of worker/worker.js for other countries).

## Update v5: reply, reactions, edit, delete for everyone, voice notes
1. D1 console: run worker/migration-005-chat-actions.sql ONCE (adds columns and an `actions` table, deletes nothing). Run 004 first if you have not.
2. Deploy the new worker (paste worker/worker.bundle.js, or push to GitHub).
3. Relay phone (Termux): replace index.js, then restart:  tmux kill-session -t wa ; tmux new -s wa 'bash ~/baileys-messenger/start.sh'
4. Build/install the new APK (GitHub Actions > Build Android APK). The app now asks for microphone permission the first time you record.
Use: long-press a message in the app (right-click in the web panel) for React / Reply / Edit / Delete for me / Delete for everyone.
Limits set by WhatsApp: edit works for about 15 minutes and only on your own text messages; delete-for-everyone only on your own sent messages.
Voice notes: tap the microphone (shown when the text box is empty), tap the red square to send. They are recorded as AAC (.m4a); if a phone plays them as a normal audio file instead of a voice note, tell me and I will switch the format.

## Update v6: Account manager inside the app
- The 1 / 2 / 3 / 4 chips are gone from the main screen. Tap the account name at the top (with the small arrow) to open the Account manager.
- In the manager: switch account, add account, rename, restart, log out and re-link, delete, and show the QR code to link an account (tap Link).
- No new migration. Deploy the new worker.bundle.js, then build and install the new APK. The app now includes the ZXing library to draw QR codes.

## Update v7: encryption at rest (optional, recommended)
What it protects: message text, quoted text, edited text and every stored photo/file are encrypted (AES-256-GCM) before they are saved in Cloudflare D1/KV. Someone who only gets the database or file storage sees unreadable data.
What it does NOT protect: numbers, times, delivery status, file names and file types stay readable (the chat list needs them). The Worker holds the key, so someone with full access to your Cloudflare account could read everything; and the relay phone still sees messages in the clear, like any WhatsApp client.

Steps (about 10 minutes):
1. Back up first. In the Cloudflare dashboard open your D1 database and note that Time Travel can restore it to an earlier point; or export it if you prefer a file copy.
2. Make a key (32 random bytes). In Termux:   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   WRITE THIS KEY DOWN somewhere safe, separate from the phone. If you lose it, every encrypted message and file is lost for good.
3. Cloudflare dashboard > your Worker > Settings > Variables and Secrets > add a SECRET named ENC_KEY with that value. (Not a plain variable.)
4. Deploy the new worker.bundle.js (paste it as before). From now on all NEW data is encrypted and everything still reads normally.
5. Encrypt the OLD data once:   node encrypt-old.js https://YOUR-WORKER-URL YOUR_APP_KEY
   It prints progress and can be run again safely.
6. No change is needed in the app or the relay.
Do not change or remove ENC_KEY afterwards: with a missing or wrong key the app shows "[encrypted: ENC_KEY missing]" or "[could not decrypt]" instead of the text, and files do not open. Putting the right key back fixes it.

## Update v8: real icons instead of emoji
Microphone/stop, paperclip, reply, edit, delete, delete-for-everyone, restart, log out and QR now use Material icons. The six reaction emojis stay emojis (they are the reaction itself). This adds the material-icons-extended library, so the APK grows a few MB; no migration or worker change is needed, just build and install the new APK.

## Update v9: in-app players, voice notes that WhatsApp can play, Status, Groups, online / last seen
1. D1 console: run worker/migration-006-groups-status.sql ONCE (adds columns and a chat_meta table, deletes nothing). Migrations 002-005 must already be done.
2. Deploy the new worker.bundle.js. Restart the relay with the new index.js.
3. Build and install the new APK.

What is new
- Tap a photo: full-screen viewer with pinch zoom (double tap resets). Tap a video: plays inside the app. Audio and voice messages have a play/pause bar with a seek slider.
- Voice notes: the app now records OGG/Opus (what WhatsApp plays) on Android 10+. For anything else the relay converts with ffmpeg if it is installed (Termux: pkg install ffmpeg; Windows: install ffmpeg and add it to PATH). Without ffmpeg a non-Opus voice note is sent as is and may not play on WhatsApp; the relay prints a warning.
- Status tab (next to Chats): see your contacts' statuses (kept 24 hours), view them like stories (tap right = next, left = back), post a text status with a colour or a photo/video. Your status is shown to people you have chatted with.
- Groups: group messages appear as chats with the group name and the sender's name on each message. Start a new chat > pick a group. Send, reply, react, edit and delete work in groups. Not included yet: creating groups, adding or removing members.
- Names: chats show the contact's WhatsApp name when known.
- Online: under the name you see "online", "typing...", or "last seen ...". It only works if the other person has not hidden last seen / online in their WhatsApp privacy settings. The relay window prints a line "presence <number>: available" whenever it receives one, which helps to check it.

## Update v10: create groups, manage members, location, contact, poll, block, profile
1. D1 console: run worker/migration-007-commands.sql ONCE (adds a `commands` table, deletes nothing). Migrations 002-006 must already be done.
2. Deploy the new worker.bundle.js, replace the relay's index.js and restart the relay.
3. Build and install the new APK. The app now also asks for location permission, only when you tap "Use my current location".

What is new in the app
- Attach (paperclip) now opens a menu: Photo/video/file, Location, Contact, Poll.
  Location: current position (needs location switched on) or type the coordinates. Tapping a received location opens Maps.
  Contact: name + number is sent as a contact card; a received card has a "Message" button.
  Poll: question + 2-12 options, one or several answers. Received polls are shown, but vote counts are not shown in the app.
- Groups: New chat > New group (name + phone numbers). Inside a group, the top-right menu > Group info: members, make/remove admin, remove, add a member, rename, copy invite link, leave.
  WhatsApp only lets admins change members. People whose privacy settings block group invites cannot be added.
- Block: inside a chat, top-right menu > Block contact / Unblock contact.
- Profile: Account manager (tap the account name) > the three dots of an account > Profile: change name, about text and profile picture.
- These actions are carried out by the relay, so it must be running and the account online; otherwise the app says "The account is offline" after about 90 seconds.
Not in the web panel: it only shows these messages as text.

## Update v11: the app looks and behaves like WhatsApp
- Chat list: bigger round pictures, name in bold, last message in grey with the delivery ticks, time on the right (green with a green number badge when there are unread messages), "Yesterday" / date for older chats, no divider lines, a green chat button at the bottom right.
- Top bar: account name (tap to switch / manage accounts), a search icon that filters your chats, and a three-dot menu (Accounts, Connection settings). Tabs Chats / Status with a white underline.
- Chat screen: day labels ("Today", "Yesterday", "5 December 2026"), tighter bubbles with the small WhatsApp "tail", the time and ticks at the end of the last line of the text, a rounded message box with the paperclip inside it, and a round green mic / send button.
- Worker: the chat list now also carries the status of the last message (for the ticks). Deploy the new worker.bundle.js; no new migration, then build the APK.
Not copied: voice and video calls, the emoji keyboard, wallpaper pictures, the Communities tab (WhatsApp Web protocol cannot do calls).


## Phone-only update

Baileys phone-only, no external server. The phone-only source is in `wabaileys-phone-source.zip` in this repository. Extract the zip at the repository root to get `.github/workflows/build-apk.yml`, `phone-js/*`, `android/*`, `native-bridge.cpp`, and `README.md`.
