// One-time helper: encrypts messages and files saved BEFORE you set ENC_KEY.
// Usage (Termux or any computer with Node):  node encrypt-old.js https://your-worker.workers.dev YOUR_APP_KEY
// Safe to run again: anything already encrypted is skipped.
const [url, key] = process.argv.slice(2)
if (!url || !key) { console.log('Usage: node encrypt-old.js <WORKER_URL> <APP_KEY>'); process.exit(1) }
const post = async (body) => {
  const r = await fetch(url.replace(/\/$/, '') + '/api/admin/encrypt-old', {
    method: 'POST', headers: { 'x-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status)
  return j
}
let total = 0
for (;;) {
  const r = await post({})
  total += r.converted
  console.log(`messages: converted ${r.converted}, left ${r.left}`)
  if (r.left === 0 || r.converted === 0) break
}
let cursor, files = 0
for (;;) {
  const r = await post({ files: true, cursor })
  files += r.encrypted
  console.log(`files: encrypted ${r.encrypted}, already ${r.already}`)
  if (r.finished || !r.cursor) break
  cursor = r.cursor
}
console.log(`Done. ${total} messages and ${files} files encrypted.`)
