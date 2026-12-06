// Baileys relay: runs one WhatsApp session per account listed in the Cloudflare Worker.
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  downloadMediaMessage,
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
const AUTH_ROOT = process.env.AUTH_DIR || 'auth'
const authDir = (id) => `${AUTH_ROOT}/${id}`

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


const subscribed = new Map() // presence subscriptions we already made
const MAX_MEDIA = 25 * 1024 * 1024
const MEDIA_KINDS = {
  imageMessage: 'image', videoMessage: 'video', audioMessage: 'audio',
  documentMessage: 'document', stickerMessage: 'sticker',
}

// unwrap ephemeral / view-once wrappers so the real message is visible
function unwrap(message) {
  let m = message
  for (let i = 0; i < 4; i++) {
    const inner = m?.ephemeralMessage?.message || m?.viewOnceMessage?.message ||
      m?.viewOnceMessageV2?.message || m?.documentWithCaptionMessage?.message
    if (!inner) break
    m = inner
  }
  return m
}

async function uploadMedia(buf, name, mime) {
  const r = await fetch(`${WORKER_URL}/api/relay/media?name=${encodeURIComponent(name)}&mime=${encodeURIComponent(mime)}`, {
    method: 'POST',
    headers: { 'x-api-key': RELAY_KEY, 'content-type': 'application/octet-stream' },
    body: buf,
  })
  if (!r.ok) throw new Error(`media upload ${r.status}`)
  return (await r.json()).key
}

async function downloadFromWorker(key) {
  const r = await fetch(`${WORKER_URL}/api/relay/media/${key}`, { headers: { 'x-api-key': RELAY_KEY } })
  if (!r.ok) throw new Error(`media fetch ${r.status}`)
  return Buffer.from(await r.arrayBuffer())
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

  // delivered / read ticks for messages we sent
  sock.ev.on('messages.update', (updates) => {
    for (const u of updates) {
      if (!u.key?.fromMe || !u.key.id || typeof u.update?.status !== 'number') continue
      const st = u.update.status // 3 = delivered, 4 = read, 5 = played
      if (st < 3) continue
      relay('/api/relay/ack', { account: Number(id), wa_id: u.key.id, status: st >= 4 ? 'read' : 'delivered' }).catch(() => {})
    }
  })

  // online / typing of people we are watching
  sock.ev.on('presence.update', ({ id: jid, presences }) => {
    if (!jid || jid.endsWith('@g.us')) return
    const p = presences?.[jid] || Object.values(presences || {})[0]
    if (!p?.lastKnownPresence) return
    const number = jid.split('@')[0].split(':')[0]
    relay('/api/relay/presence', { account: Number(id), number, state: p.lastKnownPresence }).catch(() => {})
  })

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return
    for (const m of messages) {
      if (!m.message) continue
      // the other person reacted, edited or deleted a message
      const pm = m.message.protocolMessage || m.message.editedMessage?.message?.protocolMessage
      if (!m.key.fromMe && pm && (pm.type === 0 || pm.type === 14) && pm.key?.id) {
        const kind = pm.type === 0 ? 'revoke' : 'edit'
        const t = pm.editedMessage?.conversation || pm.editedMessage?.extendedTextMessage?.text || ''
        relay('/api/relay/event', { account: Number(id), kind, wa_id: pm.key.id, text: t }).catch(() => {})
        continue
      }
      if (!m.key.fromMe && m.message.reactionMessage?.key?.id) {
        relay('/api/relay/event', { account: Number(id), kind: 'reaction', wa_id: m.message.reactionMessage.key.id, text: m.message.reactionMessage.text || '' }).catch(() => {})
        continue
      }
      if (m.key.fromMe) continue
      const jid = m.key.remoteJid
      if (jid.endsWith('@g.us')) continue
      // Baileys 7 may give an internal LID; use the real phone-number JID when WhatsApp provides it
      const from = jid.endsWith('@lid') ? (m.key.remoteJidAlt || jid) : jid
      const msg = unwrap(m.message)
      const text =
        msg.conversation ||
        msg.extendedTextMessage?.text ||
        msg.imageMessage?.caption ||
        msg.videoMessage?.caption ||
        msg.documentMessage?.caption ||
        ''
      const kindKey = Object.keys(MEDIA_KINDS).find((k) => msg[k])
      const number = from.split('@')[0]

      ;(async () => {
        const payload = { account: Number(id), number, body: text, wa_id: m.key.id }
        const ctx = msg.extendedTextMessage?.contextInfo || msg[kindKey]?.contextInfo
        if (ctx?.stanzaId) {
          const q = ctx.quotedMessage || {}
          payload.reply_wa_id = ctx.stanzaId
          payload.reply_text = q.conversation || q.extendedTextMessage?.text || q.imageMessage?.caption || q.videoMessage?.caption ||
            (q.imageMessage ? 'Photo' : q.videoMessage ? 'Video' : q.audioMessage ? 'Audio' : q.documentMessage ? 'File' : '')
        }
        if (msg.audioMessage?.ptt) payload.ptt = true
        if (kindKey) {
          const info = msg[kindKey]
          payload.media_type = MEDIA_KINDS[kindKey]
          payload.media_mime = info.mimetype || 'application/octet-stream'
          payload.media_name = info.fileName || `${MEDIA_KINDS[kindKey]}`
          try {
            if (Number(info.fileLength || 0) > MAX_MEDIA) throw new Error('too large')
            const buf = await downloadMediaMessage(m, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage })
            payload.media_key = await uploadMedia(buf, payload.media_name, payload.media_mime)
          } catch (e) {
            console.log(`[${id}] media skipped:`, e.message)
            payload.body = (text ? text + '\n' : '') + `[${payload.media_type} could not be loaded]`
            delete payload.media_type
          }
        }
        if (!payload.body && !payload.media_key) return
        console.log(`[${id}] ${from}: ${payload.body || '[' + (payload.media_type || 'media') + ']'}`)
        await relay('/api/relay/incoming', payload)
      })().catch((e) => console.log(`[${id}] incoming error:`, e.message))
    }
  })
}

// fetch profile pictures for numbers the Worker says are missing/stale (max 5 per cycle)
async function refreshAvatars() {
  const { todo } = await relay('/api/relay/avatar-todo')
  for (const t of todo || []) {
    const s = sessions.get(String(t.account_id))
    if (!s || s.status !== 'online') continue
    let mediaKey = null
    try {
      const url = await s.sock.profilePictureUrl(toJid(t.number), 'image') // throws / undefined if hidden or none
      if (url) {
        const r = await fetch(url)
        if (r.ok) {
          const buf = Buffer.from(await r.arrayBuffer())
          if (buf.length && buf.length < 2 * 1024 * 1024) {
            mediaKey = await uploadMedia(buf, `avatar-${t.number}.jpg`, r.headers.get('content-type') || 'image/jpeg')
          }
        }
      }
    } catch (e) { /* no picture or hidden: store as empty so we do not retry for 3 days */ }
    await relay('/api/relay/avatar', { account: t.account_id, number: t.number, media_key: mediaKey }).catch(() => {})
    await sleep(800)
  }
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

async function doAction(a) {
  const s = sessions.get(String(a.account_id))
  if (!s || s.status !== 'online') throw new Error('account offline')
  if (!a.wa_id) throw new Error('message has no WhatsApp id (too old)')
  const jid = toJid(a.number)
  const key = { remoteJid: jid, fromMe: a.direction === 'out', id: a.wa_id }
  if (a.kind === 'react') return s.sock.sendMessage(jid, { react: { text: a.text || '', key } })
  if (a.kind === 'edit') return s.sock.sendMessage(jid, { text: a.text, edit: key })
  if (a.kind === 'revoke') return s.sock.sendMessage(jid, { delete: key })
  throw new Error('unknown action')
}

async function send(id, job) {
  const s = sessions.get(String(id))
  if (!s || s.status !== 'online') throw new Error('account offline')
  const jid = toJid(job.number)
  const [r] = await s.sock.onWhatsApp(jid)
  if (!r?.exists) throw new Error('Number is not on WhatsApp')
  const opts = {}
  if (job.reply_wa_id) {
    opts.quoted = { key: { remoteJid: r.jid, fromMe: job.reply_dir === 'out', id: job.reply_wa_id }, message: { conversation: job.reply_text || '' } }
  }
  if (!job.media_key) return s.sock.sendMessage(r.jid, { text: job.body }, opts)

  const buf = await downloadFromWorker(job.media_key)
  if (buf.length > MAX_MEDIA) throw new Error('file too large')
  const caption = job.body || undefined
  const mimetype = job.media_mime || 'application/octet-stream'
  let content
  if (job.media_type === 'image') content = { image: buf, caption, mimetype }
  else if (job.media_type === 'video') content = { video: buf, caption, mimetype }
  else if (job.media_type === 'audio') content = job.ptt ? { audio: buf, mimetype, ptt: true } : { audio: buf, mimetype }
  else content = { document: buf, caption, mimetype, fileName: job.media_name || 'file' }
  return s.sock.sendMessage(r.jid, content, opts)
}

while (true) {
  try {
    const states = {}
    for (const [id, s] of sessions) states[id] = { status: s.status, qr: s.status === 'qr' ? s.qr : null }

    const { accounts, jobs, watch, actions } = await relay('/api/relay/sync', { states })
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

    for (const w of watch || []) {
      const s = sessions.get(String(w.account_id))
      const k = w.account_id + ':' + w.number
      if (!s || s.status !== 'online' || Date.now() - (subscribed.get(k) || 0) < 120000) continue
      subscribed.set(k, Date.now())
      s.sock.presenceSubscribe(toJid(w.number)).catch(() => {})
    }

    refreshAvatars().catch((e) => console.log('avatar error:', e.message))

    ;(async () => {
      for (const a of actions || []) {
        try { await doAction(a); await relay('/api/relay/action-done', { id: a.id, ok: true }) }
        catch (e) { await relay('/api/relay/action-done', { id: a.id, ok: false, error: e.message }).catch(() => {}) }
        await sleep(700)
      }
    })().catch(() => {})

    // each account sends its own queue, with a random gap between messages
    const byAcc = {}
    for (const j of jobs) (byAcc[j.account_id] ||= []).push(j)
    Promise.all(
      Object.values(byAcc).map(async (list) => {
        for (const j of list) {
          try {
            const res = await send(j.account_id, j)
            await relay('/api/relay/status', { id: j.id, status: 'sent', wa_id: res?.key?.id })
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
  await sleep(3000)
}
