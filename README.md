# WABaileys — Baileys on the phone itself

WhatsApp (Baileys) runs **inside this Android app** using an embedded
Node.js runtime (nodejs-mobile, Node 18.20.4). No Cloudflare Worker, no
Termux, no external server/JS anywhere.

- `android/` — the app (same UI/features as the original baileys-messenger)
- `phone-js/` — `main.js` starts a local API server on 127.0.0.1:18765
  (replaces the Worker; data in app-private files) and `relay.js`
  (the original Baileys relay) talking to that local server
- `native-bridge.cpp` — JNI bridge that starts embedded Node in a
  foreground service (`:node` process)

Install the APK, open it, add an account, scan the QR with WhatsApp
(Linked devices) on the phone. Allow notifications and exempt the app
from battery optimization so WhatsApp stays connected screen-off.

Unofficial WhatsApp client: number ban risk exists, as with any Baileys use.
