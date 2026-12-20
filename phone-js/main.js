// WABaileys on-phone entry: local API server + Baileys relay, both inside
// this app's embedded Node runtime. Nothing runs on any external server;
// the only outside connection is WhatsApp itself (Baileys socket).
import fs from 'node:fs'
import path from 'node:path'

const DATA = process.env.DATA_DIR || path.join(process.cwd(), 'data')
fs.mkdirSync(path.join(DATA, 'auth'), { recursive: true })
process.env.WORKER_URL = 'http://127.0.0.1:18765'
process.env.RELAY_KEY = 'local-relay'
process.env.AUTH_DIR = path.join(DATA, 'auth')
process.env.DEFAULT_CC = process.env.DEFAULT_CC || '91'

// Node 18 (nodejs-mobile): globalThis.crypto is behind a flag; Baileys needs it.
if (!globalThis.crypto) {
  const { webcrypto } = await import('node:crypto')
  globalThis.crypto = webcrypto
}
console.log('WABaileys phone Node starting, node', process.version, 'data', DATA)
const { startLocalServer } = await import('./local-server.js')
await startLocalServer(18765)
await import('./relay.js')
