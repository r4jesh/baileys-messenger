// Cloudflare Worker: control plane for multiple WhatsApp accounts.
// Serves the web panel at "/", the API for the panel + Android app (APP_KEY),
// and the API for the Baileys relay (RELAY_KEY). Bindings: DB (D1), MEDIA (KV, for images/files).
import panel from './panel.html'


// ---------- encryption at rest (AES-256-GCM) ----------
// ENC_KEY (secret, base64 of 32 bytes) encrypts message text, quoted text and stored files.
// Text is stored as "enc1:" + base64(iv + ciphertext). Anything without that prefix is treated as old plain text,
// so turning this on never breaks existing data; /api/admin/encrypt-old converts the old rows.
const PREFIX = 'enc1:'
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s) }
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
let _key = null
async function getKey(env) {
  if (!env.ENC_KEY) return null
  if (!_key || _key.raw !== env.ENC_KEY) {
    const raw = unb64(env.ENC_KEY)
    if (raw.length !== 32) throw new Error('ENC_KEY must be 32 bytes, base64')
    _key = { raw: env.ENC_KEY, key: await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']) }
  }
  return _key.key
}
async function encBytes(env, buf) {
  const k = await getKey(env)
  if (!k) return buf
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, buf))
  const out = new Uint8Array(4 + 12 + ct.length)
  out.set([0x45, 0x4e, 0x43, 0x31], 0); out.set(iv, 4); out.set(ct, 16)   // "ENC1" + iv + ciphertext
  return out.buffer
}
async function decBytes(env, buf) {
  const u = new Uint8Array(buf)
  if (!(u.length > 16 && u[0] === 0x45 && u[1] === 0x4e && u[2] === 0x43 && u[3] === 0x31)) return buf   // old, unencrypted file
  const k = await getKey(env)
  if (!k) throw new Error('file is encrypted but ENC_KEY is not set')
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(4, 16) }, k, u.slice(16))
}
async function enc(env, text) {
  if (text == null || text === '') return text
  const k = await getKey(env)
  if (!k) return text
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(String(text))))
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12)
  return PREFIX + b64(out)
}
async function dec(env, text) {
  if (typeof text !== 'string' || !text.startsWith(PREFIX)) return text
  const k = await getKey(env)
  if (!k) return '[encrypted: ENC_KEY missing]'
  try {
    const u = unb64(text.slice(PREFIX.length))
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, k, u.slice(12)))
  } catch { return '[could not decrypt]' }
}
async function decRows(env, rows) {
  for (const r of rows) {
    if ('body' in r) r.body = await dec(env, r.body)
    if ('reply_text' in r) r.reply_text = await dec(env, r.reply_text)
  }
  return rows
}

const json = (o, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } })
const LIVE_MS = 30000
const DEFAULT_CC = '91'
// digits only; a bare 10-digit number gets the default country code so one person is always one chat
const norm = (s) => { const n = String(s || '').replace(/\D/g, ''); return n.length === 10 ? DEFAULT_CC + n : n }
const MAX_MEDIA = 25 * 1024 * 1024 // KV value limit
const MEDIA_TTL = 60 * 60 * 24 * 30 // files expire after 30 days

export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    const p = url.pathname
    const now = Date.now()

    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      return new Response(panel, { headers: { 'content-type': 'text/html;charset=utf-8' } })
    }

    const key = req.headers.get('x-api-key') || ''
    const expected = p.startsWith('/api/relay/') ? env.RELAY_KEY : env.APP_KEY
    if (!expected || key !== expected) return json({ error: 'unauthorized' }, 401)

    const db = env.DB

    // ---------- media (KV) ----------
    // relay uploads raw bytes:  POST /api/relay/media?name=..&mime=..   -> { key }
    if (req.method === 'POST' && p === '/api/relay/media') {
      const buf = await req.arrayBuffer()
      if (!buf.byteLength) return json({ error: 'empty' }, 400)
      if (buf.byteLength > MAX_MEDIA) return json({ error: 'file too large (max 25 MB)' }, 413)
      const mime = url.searchParams.get('mime') || 'application/octet-stream'
      const name = (url.searchParams.get('name') || 'file').slice(0, 120)
      const mkey = crypto.randomUUID()
      await env.MEDIA.put(mkey, await encBytes(env, buf), { expirationTtl: MEDIA_TTL, metadata: { mime, name } })
      return json({ ok: true, key: mkey })
    }
    // app/panel uploads raw bytes to send a file: POST /api/media?name=..&mime=..
    if (req.method === 'POST' && p === '/api/media') {
      const buf = await req.arrayBuffer()
      if (!buf.byteLength) return json({ error: 'empty' }, 400)
      if (buf.byteLength > MAX_MEDIA) return json({ error: 'file too large (max 25 MB)' }, 413)
      const mime = url.searchParams.get('mime') || 'application/octet-stream'
      const name = (url.searchParams.get('name') || 'file').slice(0, 120)
      const mkey = crypto.randomUUID()
      await env.MEDIA.put(mkey, await encBytes(env, buf), { expirationTtl: MEDIA_TTL, metadata: { mime, name } })
      return json({ ok: true, key: mkey })
    }
    // download (APP_KEY via header, relay via RELAY_KEY): GET /api/media/<key>  or /api/relay/media/<key>
    const mm = p.match(/^\/api\/(?:relay\/)?media\/([0-9a-f-]{36})$/)
    if (req.method === 'GET' && mm) {
      const { value, metadata } = await env.MEDIA.getWithMetadata(mm[1], 'arrayBuffer')
      if (!value) return json({ error: 'expired or not found' }, 404)
      let plain
      try { plain = await decBytes(env, value) } catch { return json({ error: 'cannot decrypt this file (wrong or missing ENC_KEY)' }, 500) }
      return new Response(plain, {
        headers: {
          'content-type': metadata?.mime || 'application/octet-stream',
          'content-disposition': `inline; filename="${(metadata?.name || 'file').replace(/"/g, '')}"`,
          'cache-control': 'private, max-age=86400',
        },
      })
    }
    try {
      const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await req.json().catch(() => ({}))

      // ---------- panel / Android app ----------
      if (req.method === 'GET' && p === '/api/accounts') {
        const { results } = await db.prepare('SELECT id, name, status, qr, relay_seen FROM accounts ORDER BY id').all()
        return json({
          accounts: results.map((a) => {
            const state = a.relay_seen && now - a.relay_seen < LIVE_MS ? a.status : 'offline'
            return { id: a.id, name: a.name, state, qr: state === 'qr' ? a.qr : null }
          }),
        })
      }

      if (req.method === 'POST' && p === '/api/accounts') {
        const name = String(body.name || '').trim().slice(0, 40)
        if (!name) return json({ error: 'name required' }, 400)
        const r = await db.prepare('INSERT INTO accounts (name, created_at) VALUES (?, ?)').bind(name, now).run()
        return json({ ok: true, id: r.meta.last_row_id })
      }

      const m = p.match(/^\/api\/accounts\/(\d+)(\/command)?$/)
      if (m) {
        const id = Number(m[1])
        if (req.method === 'DELETE' && !m[2]) {
          await db.batch([
            db.prepare('DELETE FROM messages WHERE account_id = ?').bind(id),
            db.prepare('DELETE FROM avatars WHERE account_id = ?').bind(id),
            db.prepare('DELETE FROM actions WHERE account_id = ?').bind(id),
            db.prepare('DELETE FROM presence WHERE account_id = ?').bind(id),
            db.prepare('DELETE FROM presence_watch WHERE account_id = ?').bind(id),
            db.prepare('DELETE FROM accounts WHERE id = ?').bind(id),
          ])
          return json({ ok: true })
        }
        if ((req.method === 'PATCH' || req.method === 'POST') && !m[2]) {  // POST too: Android's HttpURLConnection has no PATCH
          const nm = String(body.name || '').trim().slice(0, 40)
          if (!nm) return json({ error: 'name required' }, 400)
          await db.prepare('UPDATE accounts SET name = ? WHERE id = ?').bind(nm, id).run()
          return json({ ok: true })
        }
        if (req.method === 'POST' && m[2]) {
          if (!['logout', 'restart'].includes(body.command)) return json({ error: 'bad command' }, 400)
          await db.prepare('UPDATE accounts SET command = ? WHERE id = ?').bind(body.command, id).run()
          return json({ ok: true })
        }
      }

      if (req.method === 'GET' && p === '/api/messages') {
        const limit = Math.min(Number(url.searchParams.get('limit')) || 50, 200)
        const acc = Number(url.searchParams.get('account')) || 0
        const sql = 'SELECT id, account_id, direction, number, body, status, error, created_at, media_key, media_type, media_name, media_mime, reply_text, reaction, my_reaction, edited, deleted, ptt FROM messages'
        const { results } = acc
          ? await db.prepare(sql + ' WHERE account_id = ? ORDER BY id DESC LIMIT ?').bind(acc, limit).all()
          : await db.prepare(sql + ' ORDER BY id DESC LIMIT ?').bind(limit).all()
        return json({ messages: await decRows(env, results) })
      }

      // ---------- conversations (one entry per number, per account) ----------
      if (req.method === 'GET' && p === '/api/conversations') {
        const acc = Number(url.searchParams.get('account')) || 0
        if (!acc) return json({ error: 'account required' }, 400)
        const { results } = await db.prepare(
          `SELECT m.number, m.body, m.direction, m.media_type, m.created_at AS ts,
                  (SELECT COUNT(*) FROM messages u WHERE u.account_id = m.account_id AND u.number = m.number
                     AND u.direction = 'in' AND u.read_at IS NULL) AS unread,
                  (SELECT a.media_key FROM avatars a WHERE a.account_id = m.account_id AND a.number = m.number) AS avatar
           FROM messages m
           WHERE m.account_id = ? AND m.id IN (SELECT MAX(id) FROM messages WHERE account_id = ? GROUP BY number)
           ORDER BY m.id DESC`
        ).bind(acc, acc).all()
        return json({ conversations: await decRows(env, results) })
      }

      if (req.method === 'GET' && p === '/api/thread') {
        const acc = Number(url.searchParams.get('account')) || 0
        const num = norm(url.searchParams.get('number'))
        const limit = Math.min(Number(url.searchParams.get('limit')) || 100, 300)
        if (!acc || !num) return json({ error: 'account and number required' }, 400)
        const { results } = await db.prepare(
          'SELECT id, account_id, direction, number, body, status, error, created_at, media_key, media_type, media_name, media_mime, reply_text, reaction, my_reaction, edited, deleted, ptt FROM messages WHERE account_id = ? AND number = ? ORDER BY id DESC LIMIT ?'
        ).bind(acc, num, limit).all()
        const av = await db.prepare('SELECT media_key FROM avatars WHERE account_id = ? AND number = ?').bind(acc, num).first()
        return json({ messages: await decRows(env, results), avatar: av?.media_key || null })
      }

      if (req.method === 'POST' && p === '/api/thread/read') {
        const num = norm(body.number)
        if (!num || !Number(body.account)) return json({ error: 'account and number required' }, 400)
        await db.prepare("UPDATE messages SET read_at = ? WHERE account_id = ? AND number = ? AND direction = 'in' AND read_at IS NULL")
          .bind(now, Number(body.account), num).run()
        return json({ ok: true })
      }

      // ---------- one-time conversion of data saved before ENC_KEY was set ----------
      // POST /api/admin/encrypt-old  {"files": false}  -> encrypts a batch of old messages, returns how many are left
      // POST /api/admin/encrypt-old  {"files": true, "cursor": "..."}  -> encrypts a batch of old files, returns the next cursor
      if (req.method === 'POST' && p === '/api/admin/encrypt-old') {
        if (!(await getKey(env))) return json({ error: 'set the ENC_KEY secret first' }, 400)
        if (body.files) {
          const page = await env.MEDIA.list({ cursor: body.cursor || undefined, limit: 50 })
          let done = 0, skipped = 0
          for (const k of page.keys) {
            const { value, metadata } = await env.MEDIA.getWithMetadata(k.name, 'arrayBuffer')
            if (!value) continue
            const u = new Uint8Array(value)
            if (u.length > 16 && u[0] === 0x45 && u[1] === 0x4e && u[2] === 0x43 && u[3] === 0x31) { skipped++; continue }
            await env.MEDIA.put(k.name, await encBytes(env, value), k.expiration ? { metadata, expiration: k.expiration } : { metadata })
            done++
          }
          return json({ ok: true, encrypted: done, already: skipped, cursor: page.list_complete ? null : page.cursor, finished: page.list_complete })
        }
        const { results: rows } = await db.prepare(
          "SELECT id, body, reply_text FROM messages WHERE (body IS NOT NULL AND body != '' AND body NOT LIKE 'enc1:%') OR (reply_text IS NOT NULL AND reply_text != '' AND reply_text NOT LIKE 'enc1:%') LIMIT 100"
        ).all()
        for (const r of rows) {
          await db.prepare('UPDATE messages SET body = ?, reply_text = ? WHERE id = ?')
            .bind(r.body && !r.body.startsWith(PREFIX) ? await enc(env, r.body) : r.body, r.reply_text && !r.reply_text.startsWith(PREFIX) ? await enc(env, r.reply_text) : r.reply_text, r.id).run()
        }
        const { results: act } = await db.prepare("SELECT id, text FROM actions WHERE kind = 'edit' AND text IS NOT NULL AND text != '' AND text NOT LIKE 'enc1:%' LIMIT 100").all()
        for (const a of act) await db.prepare('UPDATE actions SET text = ? WHERE id = ?').bind(await enc(env, a.text), a.id).run()
        const left = await db.prepare(
          "SELECT COUNT(*) AS c FROM messages WHERE (body IS NOT NULL AND body != '' AND body NOT LIKE 'enc1:%') OR (reply_text IS NOT NULL AND reply_text != '' AND reply_text NOT LIKE 'enc1:%')"
        ).first()
        return json({ ok: true, converted: rows.length, left: left.c })
      }

      // ---------- chat tools: delete chat / delete one message ----------
      if (req.method === 'POST' && p === '/api/thread/delete') {
        const num = norm(body.number), acc = Number(body.account)
        if (!num || !acc) return json({ error: 'account and number required' }, 400)
        const { results: files } = await db.prepare(
          'SELECT media_key FROM messages WHERE account_id = ? AND number = ? AND media_key IS NOT NULL').bind(acc, num).all()
        for (const f of files) await env.MEDIA.delete(f.media_key).catch(() => {})
        await db.batch([
          db.prepare('DELETE FROM messages WHERE account_id = ? AND number = ?').bind(acc, num),
          db.prepare('DELETE FROM actions WHERE account_id = ? AND number = ?').bind(acc, num),
          db.prepare('DELETE FROM presence WHERE account_id = ? AND number = ?').bind(acc, num),
          db.prepare('DELETE FROM presence_watch WHERE account_id = ? AND number = ?').bind(acc, num),
        ])
        return json({ ok: true, deleted: files.length })
      }

      // ---------- actions on a message: react, edit, delete for everyone ----------
      if (req.method === 'POST' && p === '/api/messages/react') {
        const m = await db.prepare('SELECT id, account_id, number, wa_id FROM messages WHERE id = ?').bind(Number(body.id)).first()
        if (!m) return json({ error: 'message not found' }, 404)
        const emoji = String(body.emoji || '').slice(0, 8)           // empty string removes our reaction
        await db.batch([
          db.prepare('UPDATE messages SET my_reaction = ? WHERE id = ?').bind(emoji || null, m.id),
          db.prepare("INSERT INTO actions (account_id, number, kind, target_id, text, created_at) VALUES (?, ?, 'react', ?, ?, ?)").bind(m.account_id, m.number, m.id, emoji, now),
        ])
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/messages/edit') {
        const m = await db.prepare("SELECT id, account_id, number, created_at, media_key, direction, status FROM messages WHERE id = ?").bind(Number(body.id)).first()
        const text = String(body.text || '').trim()
        if (!m || m.direction !== 'out') return json({ error: 'only your own messages can be edited' }, 400)
        if (m.status === 'pending' || m.status === 'sending' || m.status === 'failed') return json({ error: 'message is not sent yet' }, 400)
        if (!text || text.length > 4000) return json({ error: 'invalid text' }, 400)
        if (now - m.created_at > 14 * 60 * 1000) return json({ error: 'WhatsApp only allows editing for 15 minutes' }, 400)
        await db.batch([
          db.prepare('UPDATE messages SET body = ?, edited = 1 WHERE id = ?').bind(await enc(env, text), m.id),
          db.prepare("INSERT INTO actions (account_id, number, kind, target_id, text, created_at) VALUES (?, ?, 'edit', ?, ?, ?)").bind(m.account_id, m.number, m.id, await enc(env, text), now),
        ])
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/messages/revoke') {
        const m = await db.prepare("SELECT id, account_id, number, direction, status, media_key FROM messages WHERE id = ?").bind(Number(body.id)).first()
        if (!m || m.direction !== 'out') return json({ error: 'only your own messages can be deleted for everyone' }, 400)
        if (!['sent', 'delivered', 'read'].includes(m.status)) return json({ error: 'message is not sent yet' }, 400)
        if (m.media_key) await env.MEDIA.delete(m.media_key).catch(() => {})
        await db.batch([
          db.prepare("UPDATE messages SET deleted = 1, body = '', media_key = NULL, media_type = NULL, reply_text = NULL WHERE id = ?").bind(m.id),
          db.prepare("INSERT INTO actions (account_id, number, kind, target_id, created_at) VALUES (?, ?, 'revoke', ?, ?)").bind(m.account_id, m.number, m.id, now),
        ])
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/messages/delete') {
        const id = Number(body.id)
        if (!id) return json({ error: 'id required' }, 400)
        const m = await db.prepare('SELECT media_key FROM messages WHERE id = ?').bind(id).first()
        if (m?.media_key) await env.MEDIA.delete(m.media_key).catch(() => {})
        await db.prepare('DELETE FROM messages WHERE id = ?').bind(id).run()
        return json({ ok: true })
      }

      // ---------- online / typing (app polls this; it also asks the relay to watch the number) ----------
      if (req.method === 'GET' && p === '/api/presence') {
        const acc = Number(url.searchParams.get('account')) || 0
        const num = norm(url.searchParams.get('number'))
        if (!acc || !num) return json({ error: 'account and number required' }, 400)
        await db.prepare('INSERT OR REPLACE INTO presence_watch (account_id, number, until) VALUES (?, ?, ?)').bind(acc, num, now + 90000).run()
        const r = await db.prepare('SELECT state, updated_at FROM presence WHERE account_id = ? AND number = ?').bind(acc, num).first()
        let state = 'unknown'
        if (r) {
          const age = now - r.updated_at
          if (r.state === 'composing' || r.state === 'recording') state = age < 12000 ? r.state : 'available'
          else if (r.state === 'available') state = 'available'
          else if (r.state === 'unavailable') state = 'offline'
        }
        return json({ state })
      }

      if (req.method === 'POST' && p === '/api/messages') {
        const n = norm(body.number)
        const msg = typeof body.message === 'string' ? body.message : ''
        const mkey = body.media_key ? String(body.media_key) : null
        if (n.length < 10 || n.length > 15) return json({ error: 'invalid number' }, 400)
        if (msg.length > 4000) return json({ error: 'invalid message' }, 400)
        if (!mkey && !msg.trim()) return json({ error: 'invalid message' }, 400)
        const acc = await db.prepare('SELECT id FROM accounts WHERE id = ?').bind(Number(body.account)).first()
        if (!acc) return json({ error: 'unknown account' }, 400)
        if (mkey) {
          if (!/^[0-9a-f-]{36}$/.test(mkey)) return json({ error: 'invalid media key' }, 400)
          const { value } = await env.MEDIA.getWithMetadata(mkey, 'arrayBuffer')
          if (!value) return json({ error: 'media expired or not found' }, 400)
        }
        let replyId = null, replyWa = null, replyText = null
        if (body.reply_id) {
          const rm = await db.prepare('SELECT id, wa_id, body, media_type FROM messages WHERE id = ? AND account_id = ? AND number = ?')
            .bind(Number(body.reply_id), acc.id, n).first()
          if (rm) { replyId = rm.id; replyWa = rm.wa_id; replyText = ((await dec(env, rm.body)) || ({ image: 'Photo', video: 'Video', audio: 'Audio' }[rm.media_type] || 'File')).slice(0, 120) }
        }
        const mtype = mkey ? (['image', 'video', 'audio', 'document'].includes(body.media_type) ? body.media_type : 'document') : null
        const r = await db.prepare(
          "INSERT INTO messages (account_id, direction, number, body, status, created_at, updated_at, media_key, media_type, media_name, media_mime, reply_id, reply_wa_id, reply_text, ptt) VALUES (?, 'out', ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(acc.id, n, await enc(env, msg), now, now, mkey, mtype, body.media_name ? String(body.media_name).slice(0, 120) : null, body.media_mime ? String(body.media_mime).slice(0, 100) : null,
          replyId, replyWa, await enc(env, replyText), mtype === 'audio' && body.ptt ? 1 : 0).run()
        return json({ ok: true, id: r.meta.last_row_id })
      }

      // ---------- Baileys relay ----------
      // One call per cycle: relay reports each running session's state,
      // gets back the account list (+ one-shot commands) and queued jobs.
      if (req.method === 'POST' && p === '/api/relay/sync') {
        const states = body.states || {}
        const ids = Object.keys(states).map(Number).filter(Boolean)
        if (ids.length) {
          const ph0 = ids.map(() => '?').join(',')
          const { results: cur } = await db.prepare(`SELECT id, status, qr, relay_seen FROM accounts WHERE id IN (${ph0})`).bind(...ids).all()
          const curMap = new Map(cur.map((c) => [c.id, c]))
          const changed = ids.filter((id) => {
            const c = curMap.get(id)
            if (!c) return false
            return c.status !== states[id].status || (c.qr || null) !== (states[id].qr || null) || now - c.relay_seen > 15000
          })
          if (changed.length) {
            await db.batch(changed.map((id) =>
              db.prepare('UPDATE accounts SET status = ?, qr = ?, relay_seen = ? WHERE id = ?')
                .bind(states[id].status, states[id].qr || null, now, id)))
          }
        }

        const { results: accounts } = await db.prepare('SELECT id, name, command FROM accounts ORDER BY id').all()
        const withCmd = accounts.filter((a) => a.command).map((a) => a.id)
        if (withCmd.length) {
          await db.prepare(`UPDATE accounts SET command = NULL WHERE id IN (${withCmd.map(() => '?').join(',')})`).bind(...withCmd).run()
        }

        await db.prepare(
          "UPDATE messages SET status = 'pending', updated_at = ? WHERE direction = 'out' AND status = 'sending' AND updated_at < ?"
        ).bind(now, now - 120000).run()

        const online = ids.filter((id) => states[id].status === 'online')
        let jobs = []
        if (online.length) {
          const ph = online.map(() => '?').join(',')
          const r = await db.prepare(
            `UPDATE messages SET status = 'sending', updated_at = ? WHERE id IN (
               SELECT id FROM messages WHERE direction = 'out' AND status = 'pending' AND account_id IN (${ph})
               ORDER BY id LIMIT 20) RETURNING id`
          ).bind(now, ...online).all()
          if (r.results.length) {
            const idl = r.results.map((x) => x.id)
            const res = await db.prepare(
              `SELECT id, account_id, number, body, media_key, media_type, media_name, media_mime, ptt, reply_wa_id, reply_text,
                      (SELECT q.direction FROM messages q WHERE q.wa_id = messages.reply_wa_id AND q.account_id = messages.account_id LIMIT 1) AS reply_dir
               FROM messages WHERE id IN (${idl.map(() => '?').join(',')}) ORDER BY id`
            ).bind(...idl).all()
            jobs = await decRows(env, res.results)
          }
        }
        let actions = []
        if (online.length) {
          const ph2 = online.map(() => '?').join(',')
          await db.prepare("UPDATE actions SET status = 'pending' WHERE status = 'sending' AND created_at < ?").bind(now - 120000).run()
          const ar = await db.prepare(
            `UPDATE actions SET status = 'sending' WHERE id IN (SELECT id FROM actions WHERE status = 'pending' AND account_id IN (${ph2}) ORDER BY id LIMIT 20) RETURNING id`
          ).bind(...online).all()
          if (ar.results.length) {
            const il = ar.results.map((x) => x.id)
            actions = (await db.prepare(
              `SELECT a.id, a.account_id, a.number, a.kind, a.text, m.wa_id, m.direction
               FROM actions a JOIN messages m ON m.id = a.target_id WHERE a.id IN (${il.map(() => '?').join(',')}) ORDER BY a.id`
            ).bind(...il).all()).results
            for (const a of actions) if (a.kind === 'edit') a.text = await dec(env, a.text)
          }
        }
        await db.prepare('DELETE FROM presence_watch WHERE until < ?').bind(now).run()
        const { results: watch } = await db.prepare('SELECT account_id, number FROM presence_watch').all()
        return json({ accounts, jobs, watch, actions })
      }

      // numbers whose picture was never checked, or last checked more than 3 days ago
      if (req.method === 'POST' && p === '/api/relay/avatar-todo') {
        const { results } = await db.prepare(
          `SELECT DISTINCT m.account_id, m.number FROM messages m
           LEFT JOIN avatars a ON a.account_id = m.account_id AND a.number = m.number
           WHERE m.direction = 'in' AND (a.checked_at IS NULL OR a.checked_at < ?)
           ORDER BY m.id DESC LIMIT 5`
        ).bind(now - 3 * 24 * 3600 * 1000).all()
        return json({ todo: results })
      }

      if (req.method === 'POST' && p === '/api/relay/avatar') {
        const num = String(body.number || '').replace(/\D/g, '')
        const accId = Number(body.account)
        if (!num || !accId) return json({ error: 'account and number required' }, 400)
        const mk = body.media_key ? String(body.media_key) : null
        if (mk && !/^[0-9a-f-]{36}$/.test(mk)) return json({ error: 'invalid media key' }, 400)
        const old = await db.prepare('SELECT media_key FROM avatars WHERE account_id = ? AND number = ?').bind(accId, num).first()
        await db.prepare('INSERT OR REPLACE INTO avatars (account_id, number, media_key, checked_at) VALUES (?, ?, ?, ?)')
          .bind(accId, num, mk, now).run()
        if (old?.media_key && old.media_key !== mk) await env.MEDIA.delete(old.media_key)
        return json({ ok: true })
      }

      // delivered / read ticks reported by WhatsApp
      if (req.method === 'POST' && p === '/api/relay/ack') {
        if (!['delivered', 'read'].includes(body.status) || !body.wa_id) return json({ error: 'bad ack' }, 400)
        const ok = body.status === 'read' ? "('sent','delivered')" : "('sent')"
        await db.prepare(`UPDATE messages SET status = ?, updated_at = ? WHERE account_id = ? AND wa_id = ? AND direction = 'out' AND status IN ${ok}`)
          .bind(body.status, now, Number(body.account), String(body.wa_id)).run()
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/relay/presence') {
        const num = norm(body.number)
        if (!num || !Number(body.account) || !body.state) return json({ error: 'bad presence' }, 400)
        await db.prepare('INSERT OR REPLACE INTO presence (account_id, number, state, updated_at) VALUES (?, ?, ?, ?)')
          .bind(Number(body.account), num, String(body.state).slice(0, 20), now).run()
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/relay/status') {
        if (!['sent', 'failed'].includes(body.status)) return json({ error: 'bad status' }, 400)
        await db.prepare("UPDATE messages SET status = ?, error = ?, updated_at = ?, wa_id = COALESCE(?, wa_id) WHERE id = ? AND direction = 'out'")
          .bind(body.status, body.error ? String(body.error).slice(0, 300) : null, now, body.wa_id ? String(body.wa_id).slice(0, 80) : null, Number(body.id)).run()
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/relay/action-done') {
        await db.prepare("UPDATE actions SET status = ?, error = ? WHERE id = ?")
          .bind(body.ok ? 'done' : 'failed', body.error ? String(body.error).slice(0, 300) : null, Number(body.id)).run()
        return json({ ok: true })
      }

      // the other person reacted / edited / deleted something
      if (req.method === 'POST' && p === '/api/relay/event') {
        const acc = Number(body.account), wa = String(body.wa_id || '')
        if (!acc || !wa) return json({ error: 'bad event' }, 400)
        if (body.kind === 'reaction') {
          await db.prepare('UPDATE messages SET reaction = ? WHERE account_id = ? AND wa_id = ?').bind(body.text ? String(body.text).slice(0, 8) : null, acc, wa).run()
        } else if (body.kind === 'edit') {
          await db.prepare('UPDATE messages SET body = ?, edited = 1 WHERE account_id = ? AND wa_id = ?').bind(await enc(env, String(body.text || '').slice(0, 4000)), acc, wa).run()
        } else if (body.kind === 'revoke') {
          const old = await db.prepare('SELECT media_key FROM messages WHERE account_id = ? AND wa_id = ?').bind(acc, wa).first()
          if (old?.media_key) await env.MEDIA.delete(old.media_key).catch(() => {})
          await db.prepare("UPDATE messages SET deleted = 1, body = '', media_key = NULL, media_type = NULL, reply_text = NULL WHERE account_id = ? AND wa_id = ?").bind(acc, wa).run()
        }
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/relay/incoming') {
        const inNum = String(body.number || '').replace(/\D/g, '')
        if (!inNum) return json({ error: 'bad number' }, 400)
        const inAcc = await db.prepare('SELECT id FROM accounts WHERE id = ?').bind(Number(body.account)).first()
        if (!inAcc) return json({ error: 'unknown account' }, 400)
        await db.prepare(
          "INSERT INTO messages (account_id, direction, number, body, status, created_at, updated_at, media_key, media_type, media_name, media_mime, wa_id, reply_wa_id, reply_text, ptt) VALUES (?, 'in', ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(inAcc.id, inNum, await enc(env, String(body.body || '').slice(0, 4000)), now, now,
          body.media_key || null, body.media_type || null, body.media_name || null, body.media_mime || null,
          body.wa_id ? String(body.wa_id).slice(0, 80) : null, body.reply_wa_id ? String(body.reply_wa_id).slice(0, 80) : null,
          body.reply_text ? await enc(env, String(body.reply_text).slice(0, 120)) : null, body.ptt ? 1 : 0).run()
        return json({ ok: true })
      }
    } catch (e) {
      return json({ error: e.message }, 500)
    }
    return json({ error: 'not found' }, 404)
  },
}
