// Baileys relay: runs one WhatsApp session per account listed in the Cloudflare Worker.
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys'
import pino from 'pino'
import fs from 'node:fs'

// Baileys can throw async errors (e.g. 428 "Connection Closed") while a socket is reconnecting.
// Log them instead of crashing the whole relay.
process.on('unhandledRejection', (e) => console.log('unhandled:', e?.message || e))
process.on('uncaughtException', (e) => console.log('uncaught:', e?.message || e))

const WORKER_URL = (process.env.WORKER_URL || '').replace(/\/$/, '')
const RELAY_KEY = process.env.RELAY_KEY || ''
const DEFAULT_CC = process.env.DEFAULT_CC || '91'

if (!WORKER_URL || !RELAY_KEY) {
  console.error('Set WORKER_URL and RELAY_KEY')
  process.exit(1)
}

const sessions = new Map() // id (string) -> { sock, status, qr, stopped }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const authDir = (id) => `auth/${id}`

const toJid = (num) => {
  let n = String(num).replace(/\D/g, '')
  if (n.length === 10) n = DEFAULT_CC + n
  return `${n}@s.whatsapp.net`
}

async function relay(path, body = {}) {
  const r = await fetch(WORKER_URL + path, {
    method: 'POST',
    headers: { 'x-api-key': RELAY_KEY, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error(`Worker ${r.status}`)
  return r.json()
}

async function startSession(id, name) {
  let s = sessions.get(id)
  if (!s) {
    s = { sock: null, status: 'offline', qr: null, stopped: false, name }
    sessions.set(id, s)
  }
  const { state, saveCreds } = await useMultiFileAuthState(authDir(id))
  const { version } = await fetchLatestBaileysVersion()
  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: [s.name || `WABaileys ${id}`, 'Chrome', '1.0.0'], // shows in Linked devices
  })
  s.sock = sock

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (s.sock !== sock) return // old socket
    if (qr) { s.status = 'qr'; s.qr = qr }
    if (connection === 'open') { s.status = 'online'; s.qr = null; console.log(`[${id}] connected`) }
    if (connection === 'close') {
      s.status = 'offline'
      if (s.stopped) return
      const code = lastDisconnect?.error?.output?.statusCode
      if (code === DisconnectReason.loggedOut) {
        fs.rmSync(authDir(id), { recursive: true, force: true })
        setTimeout(() => startSession(id, s.name), 1000) // fresh QR
      } else {
        setTimeout(() => startSession(id, s.name), 3000)
      }
    }
  })

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) {
      if (!m.message || m.key.fromMe) continue
      const jid = m.key.remoteJid
      if (jid.endsWith('@g.us')) continue
      // Baileys 7 may give an internal LID; use the real phone-number JID when WhatsApp provides it
      const from = jid.endsWith('@lid') ? (m.key.remoteJidAlt || jid) : jid
      const text =
        m.message.conversation ||
        m.message.extendedTextMessage?.text ||
        m.message.imageMessage?.caption ||
        ''
      if (!text) continue
      console.log(`[${id}] ${from}: ${text}`)
      relay('/api/relay/incoming', { account: Number(id), number: from.split('@')[0], body: text }).catch(() => {})
    }
  })
}

async function stopSession(id) {
  const s = sessions.get(id)
  if (!s) return
  s.stopped = true
  try { await s.sock?.logout() } catch {} // unlinks the device from the phone
  fs.rmSync(authDir(id), { recursive: true, force: true })
  sessions.delete(id)
  console.log(`[${id}] removed`)
}

async function send(id, number, text) {
  const s = sessions.get(String(id))
  if (!s || s.status !== 'online') throw new Error('account offline')
  const jid = toJid(number)
  const [r] = await s.sock.onWhatsApp(jid)
  if (!r?.exists) throw new Error('Number is not on WhatsApp')
  return s.sock.sendMessage(r.jid, { text })
}

while (true) {
  try {
    const states = {}
    for (const [id, s] of sessions) states[id] = { status: s.status, qr: s.status === 'qr' ? s.qr : null }

    const { accounts, jobs } = await relay('/api/relay/sync', { states })
    const wanted = new Set(accounts.map((a) => String(a.id)))

    for (const a of accounts) {
      const id = String(a.id)
      const s = sessions.get(id)
      if (!s) { startSession(id, a.name).catch((e) => console.log(`[${id}] start error:`, e.message)); continue }
      s.name = a.name
      if (a.command === 'logout') s.sock?.logout().catch(() => {}) // close handler wipes auth and shows a new QR
      if (a.command === 'restart') s.sock?.end(new Error('restart'))
    }
    for (const id of [...sessions.keys()]) if (!wanted.has(id)) await stopSession(id)

    // each account sends its own queue, with a random gap between messages
    const byAcc = {}
    for (const j of jobs) (byAcc[j.account_id] ||= []).push(j)
    Promise.all(
      Object.values(byAcc).map(async (list) => {
        for (const j of list) {
          try {
            await send(j.account_id, j.number, j.body)
            await relay('/api/relay/status', { id: j.id, status: 'sent' })
          } catch (e) {
            await relay('/api/relay/status', { id: j.id, status: 'failed', error: e.message }).catch(() => {})
          }
          await sleep(1500 + Math.random() * 2500)
        }
      })
    ).catch(() => {})
  } catch (e) {
    console.log('sync error:', e.message)
  }
  await sleep(1000)
}
