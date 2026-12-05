// Cloudflare Worker: control plane for multiple WhatsApp accounts.
// Serves the web panel at "/", the API for the panel + Android app (APP_KEY),
// and the API for the Baileys relay (RELAY_KEY). Binding: DB (D1).
import panel from './panel.html'

const json = (o, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } })
const LIVE_MS = 30000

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
        const sql = 'SELECT id, account_id, direction, number, body, status, error, created_at FROM messages'
        const { results } = acc
          ? await db.prepare(sql + ' WHERE account_id = ? ORDER BY id DESC LIMIT ?').bind(acc, limit).all()
          : await db.prepare(sql + ' ORDER BY id DESC LIMIT ?').bind(limit).all()
        return json({ messages: results })
      }

      if (req.method === 'POST' && p === '/api/messages') {
        const n = String(body.number || '').replace(/\D/g, '')
        const msg = body.message
        if (n.length < 10 || n.length > 15) return json({ error: 'invalid number' }, 400)
        if (typeof msg !== 'string' || !msg.trim() || msg.length > 4000) return json({ error: 'invalid message' }, 400)
        const acc = await db.prepare('SELECT id FROM accounts WHERE id = ?').bind(Number(body.account)).first()
        if (!acc) return json({ error: 'unknown account' }, 400)
        const r = await db.prepare(
          "INSERT INTO messages (account_id, direction, number, body, status, created_at, updated_at) VALUES (?, 'out', ?, ?, 'pending', ?, ?)"
        ).bind(acc.id, n, msg, now, now).run()
        return json({ ok: true, id: r.meta.last_row_id })
      }

      // ---------- Baileys relay ----------
      // One call per cycle: relay reports each running session's state,
      // gets back the account list (+ one-shot commands) and queued jobs.
      if (req.method === 'POST' && p === '/api/relay/sync') {
        const states = body.states || {}
        const ids = Object.keys(states).map(Number).filter(Boolean)
        if (ids.length) {
          await db.batch(ids.map((id) =>
            db.prepare('UPDATE accounts SET status = ?, qr = ?, relay_seen = ? WHERE id = ?')
              .bind(states[id].status, states[id].qr || null, now, id)))
        }

        const { results: accounts } = await db.prepare('SELECT id, name, command FROM accounts ORDER BY id').all()
        await db.prepare('UPDATE accounts SET command = NULL WHERE command IS NOT NULL').run()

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
               ORDER BY id LIMIT 20) RETURNING id, account_id, number, body`
          ).bind(now, ...online).all()
          jobs = r.results
        }
        return json({ accounts, jobs })
      }

      if (req.method === 'POST' && p === '/api/relay/status') {
        if (!['sent', 'failed'].includes(body.status)) return json({ error: 'bad status' }, 400)
        await db.prepare('UPDATE messages SET status = ?, error = ?, updated_at = ? WHERE id = ?')
          .bind(body.status, body.error || null, now, body.id).run()
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/relay/incoming') {
        await db.prepare(
          "INSERT INTO messages (account_id, direction, number, body, status, created_at, updated_at) VALUES (?, 'in', ?, ?, 'received', ?, ?)"
        ).bind(Number(body.account), String(body.number), String(body.body || '').slice(0, 4000), now, now).run()
        return json({ ok: true })
      }
    } catch (e) {
      return json({ error: e.message }, 500)
    }
    return json({ error: 'not found' }, 404)
  },
}
