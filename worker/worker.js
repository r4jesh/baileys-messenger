// Cloudflare Worker: control plane for multiple WhatsApp accounts.
// Serves the web panel at "/", the API for the panel + Android app (APP_KEY),
// and the API for the Baileys relay (RELAY_KEY). Bindings: DB (D1), MEDIA (KV, for images/files).
import panel from './panel.html'

const json = (o, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } })
const LIVE_MS = 30000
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
      await env.MEDIA.put(mkey, buf, { expirationTtl: MEDIA_TTL, metadata: { mime, name } })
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
      await env.MEDIA.put(mkey, buf, { expirationTtl: MEDIA_TTL, metadata: { mime, name } })
      return json({ ok: true, key: mkey })
    }
    // download (APP_KEY via header, relay via RELAY_KEY): GET /api/media/<key>  or /api/relay/media/<key>
    const mm = p.match(/^\/api\/(?:relay\/)?media\/([0-9a-f-]{36})$/)
    if (req.method === 'GET' && mm) {
      const { value, metadata } = await env.MEDIA.getWithMetadata(mm[1], 'arrayBuffer')
      if (!value) return json({ error: 'expired or not found' }, 404)
      return new Response(value, {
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
            db.prepare('DELETE FROM accounts WHERE id = ?').bind(id),
          ])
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
        const sql = 'SELECT id, account_id, direction, number, body, status, error, created_at, media_key, media_type, media_name, media_mime FROM messages'
        const { results } = acc
          ? await db.prepare(sql + ' WHERE account_id = ? ORDER BY id DESC LIMIT ?').bind(acc, limit).all()
          : await db.prepare(sql + ' ORDER BY id DESC LIMIT ?').bind(limit).all()
        return json({ messages: results })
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
        return json({ conversations: results })
      }

      if (req.method === 'GET' && p === '/api/thread') {
        const acc = Number(url.searchParams.get('account')) || 0
        const num = String(url.searchParams.get('number') || '').replace(/\D/g, '')
        const limit = Math.min(Number(url.searchParams.get('limit')) || 100, 300)
        if (!acc || !num) return json({ error: 'account and number required' }, 400)
        const { results } = await db.prepare(
          'SELECT id, account_id, direction, number, body, status, error, created_at, media_key, media_type, media_name, media_mime FROM messages WHERE account_id = ? AND number = ? ORDER BY id DESC LIMIT ?'
        ).bind(acc, num, limit).all()
        const av = await db.prepare('SELECT media_key FROM avatars WHERE account_id = ? AND number = ?').bind(acc, num).first()
        return json({ messages: results, avatar: av?.media_key || null })
      }

      if (req.method === 'POST' && p === '/api/thread/read') {
        const num = String(body.number || '').replace(/\D/g, '')
        if (!num || !Number(body.account)) return json({ error: 'account and number required' }, 400)
        await db.prepare("UPDATE messages SET read_at = ? WHERE account_id = ? AND number = ? AND direction = 'in' AND read_at IS NULL")
          .bind(now, Number(body.account), num).run()
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/messages') {
        const n = String(body.number || '').replace(/\D/g, '')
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
        const mtype = mkey ? (['image', 'video', 'audio', 'document'].includes(body.media_type) ? body.media_type : 'document') : null
        const r = await db.prepare(
          "INSERT INTO messages (account_id, direction, number, body, status, created_at, updated_at, media_key, media_type, media_name, media_mime) VALUES (?, 'out', ?, ?, 'pending', ?, ?, ?, ?, ?, ?)"
        ).bind(acc.id, n, msg, now, now, mkey, mtype, body.media_name ? String(body.media_name).slice(0, 120) : null, body.media_mime ? String(body.media_mime).slice(0, 100) : null).run()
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
               ORDER BY id LIMIT 20) RETURNING id, account_id, number, body, media_key, media_type, media_name, media_mime`
          ).bind(now, ...online).all()
          jobs = r.results
        }
        return json({ accounts, jobs })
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

      if (req.method === 'POST' && p === '/api/relay/status') {
        if (!['sent', 'failed'].includes(body.status)) return json({ error: 'bad status' }, 400)
        await db.prepare("UPDATE messages SET status = ?, error = ?, updated_at = ? WHERE id = ? AND direction = 'out'")
          .bind(body.status, body.error ? String(body.error).slice(0, 300) : null, now, Number(body.id)).run()
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/relay/incoming') {
        const inNum = String(body.number || '').replace(/\D/g, '')
        if (!inNum) return json({ error: 'bad number' }, 400)
        const inAcc = await db.prepare('SELECT id FROM accounts WHERE id = ?').bind(Number(body.account)).first()
        if (!inAcc) return json({ error: 'unknown account' }, 400)
        await db.prepare(
          "INSERT INTO messages (account_id, direction, number, body, status, created_at, updated_at, media_key, media_type, media_name, media_mime) VALUES (?, 'in', ?, ?, 'received', ?, ?, ?, ?, ?, ?)"
        ).bind(inAcc.id, inNum, String(body.body || '').slice(0, 4000), now, now,
          body.media_key || null, body.media_type || null, body.media_name || null, body.media_mime || null).run()
        return json({ ok: true })
      }
    } catch (e) {
      return json({ error: e.message }, 500)
    }
    return json({ error: 'not found' }, 404)
  },
}
