// Single-file build of worker.js with panel.html embedded (paste into the Cloudflare dashboard editor)
// Cloudflare Worker: control plane for multiple WhatsApp accounts.
// Serves the web panel at "/", the API for the panel + Android app (APP_KEY),
// and the API for the Baileys relay (RELAY_KEY). Bindings: DB (D1), MEDIA (KV, for images/files).
const panel = "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n<meta name=\"color-scheme\" content=\"light dark\">\n<title>WABaileys</title>\n<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">\n<link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin>\n<link href=\"https://fonts.googleapis.com/css2?family=Manrope:wght@400;600;700;800&display=swap\" rel=\"stylesheet\">\n<style>\n:root{\n  --bg:#EFEAE2;--panel:#FFFFFF;--ink:#16231D;--muted:#5E6F66;--line:#DDE4DF;--chip:#E7EDE9;\n  --accent:#008069;--on-accent:#FFFFFF;--out:#D9FDD3;--in:#FFFFFF;\n  --ok:#1B9B54;--warn:#B97A06;--bad:#C13F34;\n  --font:\"Manrope\",system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif;\n}\n@media (prefers-color-scheme:dark){\n  :root{--bg:#0B141A;--panel:#111B21;--ink:#E7EEE9;--muted:#93A59B;--line:#24332C;--chip:#1C2822;\n  --accent:#00A884;--on-accent:#0B141A;--out:#005C4B;--in:#1F2C34;--ok:#4CCB84;--warn:#E0A93A;--bad:#EE7A70}\n}\n*{box-sizing:border-box}\nhtml,body{height:100%}\nbody{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 var(--font)}\nbutton,input,textarea{font:inherit;color:inherit}\n:focus-visible{outline:2px solid var(--accent);outline-offset:2px}\n[hidden]{display:none!important}\n.ic{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}\n\n.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:0 18px;border-radius:999px;border:1px solid var(--line);background:var(--panel);cursor:pointer;font-weight:600}\n.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}\n.icon{width:40px;height:40px;padding:0;border-radius:12px;border:0;background:transparent;color:var(--muted);display:grid;place-items:center;cursor:pointer}\n.icon:hover{background:var(--chip);color:var(--ink)}\n.icon.danger:hover{color:var(--bad)}\n.field{width:100%;min-height:44px;padding:10px 14px;border-radius:12px;border:1px solid var(--line);background:var(--bg)}\n.mark{width:34px;height:34px;border-radius:11px;background:var(--accent);color:var(--on-accent);display:grid;place-items:center;flex:none}\n\n/* sign in */\n.login{min-height:100dvh;display:grid;place-items:center;padding:24px}\n.login form{width:min(360px,100%);display:grid;gap:14px}\n.login h1{margin:0;font-size:28px;font-weight:800;letter-spacing:-.02em}\n.login p{margin:0;color:var(--muted)}\n.login .err{min-height:1.4em;color:var(--bad);font-weight:600}\n\n/* layout */\n.app{display:grid;grid-template-columns:300px minmax(0,1fr);height:100dvh;max-width:1180px;margin:0 auto}\n.rail{display:flex;flex-direction:column;min-height:0;background:var(--panel);border-right:1px solid var(--line)}\n.brand{display:flex;align-items:center;gap:10px;padding:16px 12px 8px 16px}\n.brand b{flex:1;font-size:18px;font-weight:800;letter-spacing:-.02em}\n.addform{display:flex;gap:8px;padding:8px 16px}\n.accounts{display:flex;flex-direction:column;gap:2px;padding:8px;overflow:auto;min-height:0}\n.acc{display:flex;align-items:center;gap:12px;width:100%;padding:10px;border:0;border-radius:14px;background:transparent;text-align:left;cursor:pointer}\n.acc:hover,.acc.on{background:var(--chip)}\n.av{position:relative;width:42px;height:42px;border-radius:50%;display:grid;place-items:center;font-weight:800;color:#fff;flex:none}\n.av i{position:absolute;right:-2px;bottom:-2px;width:13px;height:13px;border-radius:50%;border:2px solid var(--panel);background:var(--bad)}\n.av i.online{background:var(--ok)}.av i.qr{background:var(--warn)}\n.nm{display:grid;min-width:0}\n.nm b{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.nm small{color:var(--muted)}\n\n.main{display:flex;flex-direction:column;min-width:0;min-height:0}\n.head{display:flex;align-items:center;gap:8px;min-height:64px;padding:10px 12px 10px 20px;background:var(--panel);border-bottom:1px solid var(--line)}\n.head h2{margin:0;font-size:17px;font-weight:700;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.pill{display:inline-flex;align-items:center;gap:6px;padding:3px 11px;border-radius:999px;background:var(--chip);font-size:13px;font-weight:600;white-space:nowrap}\n.pill i{width:8px;height:8px;border-radius:50%;background:var(--bad)}\n.pill.online i{background:var(--ok)}.pill.qr i{background:var(--warn)}\n.sp{flex:1}\n\n.body{flex:1;min-height:0;overflow:auto;padding:16px 20px;display:flex;flex-direction:column;gap:14px}\n.notice{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:14px;background:var(--chip)}\n.notice .ic{color:var(--warn);margin-top:2px}\n.link{display:grid;justify-items:center;gap:16px;width:min(420px,100%);margin:0 auto;padding:22px;border-radius:22px;background:var(--panel);border:1px solid var(--line)}\n.link h3{margin:0;font-size:18px;font-weight:700}\n.qrbox{padding:14px;border-radius:14px;background:#fff;min-width:120px;min-height:120px;display:grid;place-items:center;color:#555}\n.link ol{margin:0;padding-left:20px;color:var(--muted);justify-self:stretch}\n.link li{padding:2px 0}\n.empty{margin:auto;display:grid;gap:8px;justify-items:center;text-align:center;max-width:320px;color:var(--muted)}\n.empty .ic{width:34px;height:34px;color:var(--accent)}\n.empty h3{margin:4px 0 0;color:var(--ink);font-size:17px}\n.empty p{margin:0 0 6px}\n\n.thread{display:flex;flex-direction:column;gap:6px;margin-top:auto}\n.b{max-width:min(78%,520px);padding:8px 12px 6px;border-radius:18px;background:var(--in);border:1px solid var(--line)}\n.b.out{align-self:flex-end;background:var(--out);border-color:transparent;border-bottom-right-radius:6px}\n.b.in{align-self:flex-start;border-bottom-left-radius:6px}\n.who{display:block;padding:0;border:0;background:none;color:var(--muted);font-size:12px;font-weight:700;cursor:pointer;text-align:left}\n.who:hover{color:var(--accent)}\n.txt{white-space:pre-wrap;overflow-wrap:anywhere}\n.foot{display:flex;gap:5px;justify-content:flex-end;align-items:center;font-size:11px;color:var(--muted);margin-top:2px}\n.fail{font-size:12px;color:var(--bad);font-weight:600;margin-top:2px}\n\n.composer{display:grid;gap:8px;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:var(--panel);border-top:1px solid var(--line)}\n.composer .num{max-width:280px}\n.row{display:flex;gap:8px;align-items:flex-end}\n.row textarea{flex:1;min-width:0;min-height:46px;max-height:120px;resize:none;padding:12px 18px;border-radius:23px;border:1px solid var(--line);background:var(--bg)}\n.send{width:48px;height:48px;border-radius:50%;border:0;background:var(--accent);color:var(--on-accent);display:grid;place-items:center;cursor:pointer;flex:none}\n.send:disabled{opacity:.45;cursor:default}\n\n.toast{position:fixed;left:50%;top:76px;transform:translateX(-50%);max-width:min(92vw,440px);padding:10px 18px;border-radius:999px;background:var(--ink);color:var(--bg);font-weight:600;text-align:center;opacity:0;pointer-events:none;transition:opacity .2s;z-index:5}\n.toast.show{opacity:1}.toast.bad{background:var(--bad);color:#fff}\n@media (prefers-reduced-motion:reduce){.toast{transition:none}}\n\n@media (max-width:819px){\n  .app{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}\n  .rail{border-right:0;border-bottom:1px solid var(--line)}\n  .brand{padding:10px 8px 2px 14px}\n  .accounts{flex-direction:row;overflow-x:auto;padding:6px 10px 10px}\n  .acc{width:auto;flex:none;padding:5px 14px 5px 5px;border-radius:999px;background:var(--chip)}\n  .acc.on{background:var(--accent);color:var(--on-accent)}\n  .acc.on .av i{border-color:var(--accent)}\n  .av{width:32px;height:32px;font-size:13px}\n  .av i{width:11px;height:11px}\n  .nm small{display:none}\n  .head{min-height:56px;padding-left:14px;gap:4px}\n  .head .icon{width:36px;height:36px}\n  .head .pill{padding:3px 9px}\n  .body{padding:12px 14px}\n  .b{max-width:86%}\n  .toast{top:auto;bottom:calc(160px + env(safe-area-inset-bottom))}\n}\n\n/* chats list + media */\n.convs{display:flex;flex-direction:column;margin:-16px -20px;min-height:0}\n.conv{display:flex;align-items:center;gap:12px;width:100%;padding:12px 20px;border:0;border-bottom:1px solid var(--line);background:transparent;text-align:left;cursor:pointer}\n.conv:hover{background:var(--chip)}\n.conv .cav{width:42px;height:42px;border-radius:50%;display:grid;place-items:center;font-weight:800;background:var(--out);flex:none;overflow:hidden}\n.cav img,.hav img{width:100%;height:100%;object-fit:cover;display:block}\n.hav{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:13px;background:var(--out);flex:none;overflow:hidden}\n.conv .cm{flex:1;min-width:0;display:grid}\n.conv .cm b{font-weight:700}\n.conv .cm small{color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.conv .ct{display:grid;justify-items:end;gap:4px;font-size:11px;color:var(--muted)}\n.badge{min-width:20px;padding:1px 7px;border-radius:999px;background:var(--accent);color:var(--on-accent);font-weight:700;text-align:center}\n.media{display:block;max-width:100%;max-height:320px;border-radius:12px;margin:2px 0 4px;cursor:pointer;object-fit:cover}\n.fileb{display:grid;gap:2px;padding:8px 12px;margin:2px 0 4px;border-radius:12px;background:var(--chip);cursor:pointer;border:0;text-align:left;width:100%}\n.fileb small{color:var(--muted)}\n.chip{display:inline-flex;align-items:center;gap:8px;padding:4px 12px;border-radius:999px;background:var(--chip);font-size:13px;font-weight:600;cursor:pointer;border:0;max-width:100%}\n.chip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.row .icon{flex:none;width:48px;height:48px;border-radius:50%}\n.tk{display:inline-flex;align-items:center}\n.tk .ic{width:14px;height:14px}\n.tk .ic+.ic{margin-left:-9px}\n.tk.read{color:#53BDEB}\n.quote{border-left:4px solid var(--accent);background:rgba(127,127,127,.12);border-radius:8px;padding:4px 8px;margin-bottom:4px;font-size:13px;color:var(--muted);white-space:pre-wrap;overflow:hidden;max-height:3.2em}\n.rx{display:inline-block;margin-top:4px;padding:1px 8px;border-radius:12px;background:var(--chip)}\n.gone{font-style:italic;color:var(--muted)}\n.pres{font-size:12px;color:var(--accent);font-weight:600}\n</style>\n</head>\n<body>\n\n<div class=\"login\" id=\"login\" hidden>\n  <form id=\"loginform\">\n    <span class=\"mark\" id=\"lmark\"></span>\n    <h1>WABaileys</h1>\n    <p>Enter your app key to manage your WhatsApp accounts.</p>\n    <input class=\"field\" id=\"key\" type=\"password\" autocomplete=\"current-password\" placeholder=\"App key\" aria-label=\"App key\" required>\n    <button class=\"btn primary\" type=\"submit\">Sign in</button>\n    <div class=\"err\" id=\"loginerr\" role=\"alert\"></div>\n  </form>\n</div>\n\n<div class=\"app\" id=\"app\" hidden>\n  <aside class=\"rail\">\n    <div class=\"brand\">\n      <span class=\"mark\" id=\"mark\"></span>\n      <b>WABaileys</b>\n      <button class=\"icon\" id=\"toggleadd\" type=\"button\" title=\"Add account\" aria-label=\"Add account\"></button>\n    </div>\n    <form class=\"addform\" id=\"addform\" hidden>\n      <input class=\"field\" id=\"newname\" placeholder=\"Account name\" maxlength=\"40\" aria-label=\"Account name\">\n      <button class=\"btn primary\" type=\"submit\">Add</button>\n    </form>\n    <nav class=\"accounts\" id=\"accounts\" aria-label=\"Accounts\"></nav>\n  </aside>\n\n  <section class=\"main\">\n    <header class=\"head\" id=\"head\"></header>\n    <div class=\"body\" id=\"body\">\n      <div id=\"banner\"></div>\n      <div class=\"thread\" id=\"thread\"></div>\n    </div>\n    <form class=\"composer\" id=\"composer\">\n      <input class=\"field num\" id=\"num\" inputmode=\"tel\" placeholder=\"Recipient, e.g. 9876543210\" aria-label=\"Recipient number\" autocomplete=\"off\">\n      <div id=\"attchip\" hidden></div>\n      <div class=\"row\">\n        <button class=\"icon\" id=\"attach\" type=\"button\" title=\"Attach photo or file\" aria-label=\"Attach photo or file\"></button>\n        <input id=\"file\" type=\"file\" hidden>\n        <textarea id=\"text\" rows=\"1\" placeholder=\"Message\" aria-label=\"Message\"></textarea>\n        <button class=\"send\" id=\"send\" type=\"submit\" aria-label=\"Send message\"></button>\n      </div>\n    </form>\n  </section>\n</div>\n\n<div class=\"toast\" id=\"toast\" role=\"status\" aria-live=\"polite\"></div>\n\n<script src=\"https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js\"></script>\n<script>\nconst $ = (id) => document.getElementById(id);\nlet key = localStorage.getItem('key') || '';\nlet sel = Number(localStorage.getItem('sel')) || 0;\nlet openName = '', openNum = null, convs = [], attach = null, replyTo = null, editing = null; let openAv = '';\nlet accounts = [], timer, sigA = '', sigM = '', shownSel = 0, lastErr = '', tt;\nconst qrs = {};\nconst COLORS = ['#0F7B63', '#3B6FB6', '#8A5FB5', '#B5683B', '#4F8A3B', '#B5456B'];\nconst STATE = { online: 'Online', qr: 'Needs linking', offline: 'Offline' };\n\nasync function api(method, path, body) {\n  const r = await fetch(path, {\n    method,\n    headers: { 'x-api-key': key, 'content-type': 'application/json' },\n    body: body ? JSON.stringify(body) : undefined,\n  });\n  const j = await r.json().catch(() => ({}));\n  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);\n  return j;\n}\nconst h = (t, p = {}, ...k) => { const e = document.createElement(t); Object.assign(e, p); e.append(...k); return e; };\n\n// Inline SVG icons. Only these constant strings are ever parsed as HTML.\nconst ICONS = {\n  chat: '<path d=\"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z\"/>',\n  plus: '<path d=\"M12 5v14M5 12h14\"/>',\n  refresh: '<path d=\"M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/>',\n  logout: '<path d=\"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4\"/><path d=\"m16 17 5-5-5-5\"/><path d=\"M21 12H9\"/>',\n  trash: '<path d=\"M3 6h18\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\"/><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/>',\n  send: '<path d=\"m22 2-7 20-4-9-9-4Z\"/><path d=\"M22 2 11 13\"/>',\n  check: '<path d=\"M20 6 9 17l-5-5\"/>',\n  clock: '<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6l4 2\"/>',\n  alert: '<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 8v4M12 16h.01\"/>',\n  clip: '<path d=\"m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5\"/>',\n  back: '<path d=\"m15 18-6-6 6-6\"/>',\n  warn: '<path d=\"m10.3 3.9-8.5 14.7A2 2 0 0 0 3.5 21.6h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z\"/><path d=\"M12 9v4M12 17h.01\"/>',\n};\nconst ic = (n, size) => {\n  const t = document.createElement('template');\n  t.innerHTML = '<svg class=\"ic\" viewBox=\"0 0 24 24\" aria-hidden=\"true\">' + ICONS[n] + '</svg>';\n  const s = t.content.firstChild;\n  if (size) { s.style.width = s.style.height = size + 'px'; }\n  return s;\n};\nconst iconBtn = (i, label, fn, danger) => {\n  const b = h('button', { type: 'button', className: 'icon' + (danger ? ' danger' : ''), title: label, onclick: fn }, ic(i));\n  b.setAttribute('aria-label', label);\n  return b;\n};\n\nfunction toast(m, bad) {\n  const t = $('toast');\n  t.textContent = m;\n  t.className = 'toast show' + (bad ? ' bad' : '');\n  clearTimeout(tt);\n  tt = setTimeout(() => { t.className = 'toast'; }, 2800);\n}\n\nconst cur = () => accounts.find((a) => a.id === sel);\nconst initial = (a) => (a.name.match(/\\d+\\s*$/) || [(a.name.trim()[0] || '?').toUpperCase()])[0];\nconst fmt = (ts) => {\n  const d = new Date(ts);\n  const t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });\n  return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ', ' + t;\n};\n\nfunction renderAccounts() {\n  $('accounts').replaceChildren(...accounts.map((a) =>\n    h('button', { type: 'button', className: 'acc' + (a.id === sel ? ' on' : ''), onclick: () => select(a.id) },\n      h('span', { className: 'av', style: 'background:' + COLORS[a.id % COLORS.length] }, initial(a), h('i', { className: a.state })),\n      h('span', { className: 'nm' }, h('b', { textContent: a.name }), h('small', { textContent: STATE[a.state] || a.state })))));\n}\n\nfunction renderHead() {\n  const a = cur();\n  if (!a) { $('head').replaceChildren(h('h2', { textContent: 'WhatsApp accounts' })); return; }\n  $('head').replaceChildren(\n    ...(openNum ? [iconBtn('back', 'Back to chats', () => openChat(null))] : []),\n    ...(openNum ? [avatarEl('hav', openNum, openAv)] : []),\n    h('h2', { textContent: openNum ? (openName || (openNum.startsWith('g:') ? 'Group' : '+' + openNum)) : a.name }),\n    ...(openNum ? [h('small', { id: 'pres', className: 'pres' })] : []),\n    h('span', { className: 'pill ' + a.state }, h('i'), STATE[a.state] || a.state),\n    h('span', { className: 'sp' }),\n    ...(openNum ? [] : [iconBtn('chat', 'Rename account', async () => {\n      const nm = (prompt('New name for this account:', a.name) || '').trim();\n      if (!nm) return;\n      try { await api('POST', '/api/accounts/' + a.id, { name: nm }); sigA = ''; refresh(); } catch (e) { toast(e.message, true); }\n    })]),\n    iconBtn('refresh', 'Restart', () => cmd('restart', 'Restart requested')),\n    iconBtn('logout', 'Log out and re-link', () => {\n      if (confirm('Log out ' + a.name + '? You will need to scan a new QR code.')) cmd('logout', 'Logging out. A new QR code will appear here.');\n    }),\n    ...(openNum ? [iconBtn('trash', 'Delete chat', delChat, true)] : [iconBtn('trash', 'Delete account', () => del(a), true)]));\n}\n\nfunction qrBox(a) {\n  const box = h('div', { className: 'qrbox' });\n  if (!a.qr) { box.textContent = 'Waiting for QR code'; return box; }\n  if (typeof QRCode === 'undefined') { box.textContent = 'QR library could not load. Check your connection.'; return box; }\n  let c = qrs[a.id];\n  if (!c || c.text !== a.qr) {\n    const el = h('div');\n    new QRCode(el, { text: a.qr, width: 220, height: 220 });\n    c = qrs[a.id] = { text: a.qr, el };\n  }\n  box.append(c.el);\n  return box;\n}\n\nfunction renderBanner() {\n  const a = cur(), b = $('banner');\n  if (!accounts.length) {\n    b.replaceChildren(h('div', { className: 'empty' },\n      ic('chat'),\n      h('h3', { textContent: 'Add your first account' }),\n      h('p', { textContent: 'Create an account, scan its QR code with WhatsApp, then start sending.' }),\n      h('button', { type: 'button', className: 'btn primary', onclick: () => { $('addform').hidden = false; $('newname').focus(); } }, ic('plus'), 'Add account')));\n    return;\n  }\n  if (a && a.state === 'qr') {\n    b.replaceChildren(h('div', { className: 'link' },\n      h('h3', { textContent: 'Link ' + a.name }),\n      qrBox(a),\n      h('ol', {},\n        h('li', { textContent: 'Open WhatsApp on your phone' }),\n        h('li', { textContent: 'Tap Linked devices' }),\n        h('li', { textContent: 'Tap Link a device and scan this code' }))));\n    return;\n  }\n  if (a && a.state === 'offline') {\n    b.replaceChildren(h('div', { className: 'notice' }, ic('warn'),\n      h('span', { textContent: 'This account is offline. Messages you send wait in the queue until the relay is running.' })));\n    return;\n  }\n  b.replaceChildren();\n}\n\nconst blobs = {};\nasync function fetchBlob(m) {\n  if (blobs[m.media_key]) return blobs[m.media_key];\n  const r = await fetch('/api/media/' + m.media_key, { headers: { 'x-api-key': key } });\n  if (!r.ok) throw new Error('expired or unavailable');\n  const url = URL.createObjectURL(await r.blob());\n  blobs[m.media_key] = url;\n  return url;\n}\nfunction avatarEl(cls, number, avKey) {\n  const el = h('span', { className: cls, textContent: number.slice(-2) });\n  if (avKey) {\n    fetchBlob({ media_key: avKey }).then((u) => { el.textContent = ''; el.append(h('img', { src: u, alt: '' })); }).catch(() => {});\n  }\n  return el;\n}\nfunction mediaEl(m) {\n  if (m.media_type === 'image' || m.media_type === 'sticker') {\n    const img = h('img', { className: 'media', alt: 'Photo', loading: 'lazy' });\n    fetchBlob(m).then((u) => { img.src = u; img.onclick = () => window.open(u, '_blank'); })\n      .catch(() => { img.replaceWith(h('small', { textContent: 'Photo unavailable (expired?)' })); });\n    return img;\n  }\n  const label = { video: 'Video', audio: 'Audio' }[m.media_type] || 'File';\n  const b = h('button', { type: 'button', className: 'fileb' },\n    h('b', { textContent: m.media_name || label }), h('small', { textContent: label + ' - click to open' }));\n  b.onclick = async () => {\n    try {\n      const u = await fetchBlob(m);\n      const a = h('a', { href: u, download: m.media_name || 'file', target: '_blank' });\n      document.body.append(a); a.click(); a.remove();\n    } catch (e) { toast(e.message, true); }\n  };\n  return b;\n}\n\nfunction specialText(m) {\n  let d = {}; try { d = JSON.parse(m.body); } catch (e) {}\n  if (m.media_type === 'location') return 'Location: ' + (d.name ? d.name + ' ' : '') + '(' + Number(d.lat).toFixed(5) + ', ' + Number(d.lng).toFixed(5) + ')';\n  if (m.media_type === 'contact') {\n    const t = /TEL[^:]*:([+\\d\\s-]+)/.exec(d.vcard || '');\n    return 'Contact: ' + (d.name || '') + (t ? ' ' + t[1].trim() : '');\n  }\n  if (m.media_type === 'poll') return 'Poll: ' + (d.q || '') + '\\n' + (d.options || []).map((o) => '- ' + o).join('\\n');\n  return null;\n}\n\nfunction bubble(m) {\n  const out = m.direction === 'out';\n  const foot = h('div', { className: 'foot' }, (m.edited && !m.deleted ? 'Edited  ' : '') + fmt(m.created_at));\n  if (out && m.status !== 'failed') {\n    if (m.status === 'delivered' || m.status === 'read') foot.append(h('span', { className: 'tk ' + m.status, title: m.status }, ic('check', 14), ic('check', 14)));\n    else foot.append(ic(m.status === 'sent' ? 'check' : 'clock', 14));\n  }\n  const kids = [];\n  if (!out && m.sender) kids.push(h('div', { className: 'pres', textContent: m.sender_name || '+' + m.sender }));\n  if (m.reply_text && !m.deleted) kids.push(h('div', { className: 'quote', textContent: m.reply_text }));\n  if (m.deleted) kids.push(h('div', { className: 'gone', textContent: out ? 'You deleted this message' : 'This message was deleted' }));\n  else {\n    if (m.media_key) kids.push(mediaEl(m));\n    const sp = specialText(m);\n    if (sp) kids.push(h('div', { className: 'txt', textContent: sp }));\n    else if (m.body) kids.push(h('div', { className: 'txt', textContent: m.body }));\n  }\n  const rx = [m.reaction, m.my_reaction].filter((x, i, a) => x && a.indexOf(x) === i);\n  if (rx.length) kids.push(h('div', {}, h('span', { className: 'rx', textContent: rx.join(' ') })));\n  kids.push(foot);\n  if (out && m.status === 'failed') kids.push(h('div', { className: 'fail', textContent: 'Not sent: ' + (m.error || 'unknown error') }));\n  const bub = h('div', { className: 'b ' + (out ? 'out' : 'in') }, ...kids);\n  bub.oncontextmenu = (ev) => { ev.preventDefault(); msgMenu(m); };\n  return bub;\n}\n\nasync function msgMenu(m) {\n  const mine = m.direction === 'out', sentOk = ['sent', 'delivered', 'read'].includes(m.status);\n  const opts = [];\n  if (!m.deleted) { opts.push('r:React'); opts.push('p:Reply'); if (mine && sentOk && !m.media_key && m.body) opts.push('e:Edit'); }\n  opts.push('d:Delete for me');\n  if (mine && sentOk && !m.deleted) opts.push('x:Delete for everyone');\n  const ans = (prompt('Message options (type the letter):\\n' + opts.map((o) => o.replace(':', '  =  ')).join('\\n')) || '').trim().toLowerCase();\n  try {\n    if (ans === 'r') {\n      const e = prompt('Emoji to react with (leave empty to remove):', m.my_reaction || '\\uD83D\\uDC4D');\n      if (e === null) return;\n      await api('POST', '/api/messages/react', { id: m.id, emoji: e.trim() });\n    } else if (ans === 'p') { replyTo = m; editing = null; renderBar(); return; }\n    else if (ans === 'e') { editing = m; replyTo = null; $('text').value = m.body; autosize(); renderBar(); return; }\n    else if (ans === 'd') { if (!confirm('Delete from this app only?')) return; await api('POST', '/api/messages/delete', { id: m.id }); }\n    else if (ans === 'x') { if (!confirm('Delete for everyone? This cannot be undone.')) return; await api('POST', '/api/messages/revoke', { id: m.id }); }\n    else return;\n    sigM = ''; refresh();\n  } catch (e) { toast(e.message, true); }\n}\n\nfunction renderBar() {\n  const c = $('attchip');\n  const label = editing ? 'Editing: ' + editing.body : replyTo ? 'Replying to: ' + (replyTo.body || replyTo.reply_text || 'media') : '';\n  if (label) {\n    c.hidden = false;\n    c.replaceChildren(h('button', { type: 'button', className: 'chip', title: 'Cancel', onclick: () => { if (editing) $('text').value = ''; editing = null; replyTo = null; renderBar(); } },\n      h('span', { textContent: label + '  (click to cancel)' })));\n  } else renderChip();\n}\n\nfunction renderConvs() {\n  const t = $('thread');\n  if (!convs.length) {\n    t.replaceChildren(h('div', { className: 'empty' }, ic('chat'),\n      h('h3', { textContent: 'No chats on this account yet' }),\n      h('p', { textContent: 'Enter a number below and send the first message.' })));\n    return;\n  }\n  const prev = (c) => (c.direction === 'out' ? 'You: ' : '') + (({ location: 'Location', contact: 'Contact', poll: 'Poll' }[c.media_type]) || c.body || ({ image: 'Photo', video: 'Video', audio: 'Audio' }[c.media_type] || (c.media_type ? 'File' : '')));\n  t.replaceChildren(h('div', { className: 'convs' }, ...convs.map((c) =>\n    h('button', { type: 'button', className: 'conv', onclick: () => openChat(c.number, c.name) },\n      avatarEl('cav', c.number, c.avatar),\n      h('span', { className: 'cm' }, h('b', { textContent: c.name || (c.number.startsWith('g:') ? 'Group' : '+' + c.number) }), h('small', { textContent: prev(c) })),\n      h('span', { className: 'ct' }, h('span', { textContent: fmt(c.ts) }), c.unread ? h('span', { className: 'badge', textContent: String(c.unread) }) : '')))));\n}\n\nasync function delChat() {\n  if (!openNum || !confirm('Delete the whole chat with +' + openNum + '? Messages and files are removed from the app. Your WhatsApp itself is not changed.')) return;\n  try { await api('POST', '/api/thread/delete', { account: sel, number: openNum }); toast('Chat deleted'); openChat(null); }\n  catch (e) { toast(e.message, true); }\n}\n\nfunction openChat(n, nm) {\n  replyTo = null; editing = null; renderChip();\n  openName = nm || ''; openNum = n; openAv = ''; sigM = ''; shownSel = 0;\n  if (n) { $('num').value = n; localStorage.setItem('num', n); }\n  renderHead(); refresh();\n}\n\nfunction renderThread(list) {\n  const body = $('body');\n  const stick = shownSel !== sel || body.scrollHeight - body.scrollTop - body.clientHeight < 100;\n  const t = $('thread');\n  if (!sel) t.replaceChildren();\n  else if (!list.length) t.replaceChildren(h('div', { className: 'empty' }, ic('chat'),\n    h('h3', { textContent: 'No messages yet' }),\n    h('p', { textContent: 'Messages you send or receive on this account appear here.' })));\n  else t.replaceChildren(...list.map(bubble));\n  shownSel = sel;\n  if (stick) body.scrollTop = body.scrollHeight;\n}\n\nasync function refresh() {\n  if (document.hidden) return;\n  try {\n    accounts = (await api('GET', '/api/accounts')).accounts;\n    if (!accounts.some((a) => a.id === sel)) { sel = accounts[0] ? accounts[0].id : 0; localStorage.setItem('sel', sel); }\n    const sa = JSON.stringify([accounts, sel]);\n    if (sa !== sigA) { sigA = sa; renderAccounts(); renderHead(); renderBanner(); }\n    $('send').disabled = !sel;\n    if (sel && !openNum) {\n      convs = (await api('GET', '/api/conversations?account=' + sel)).conversations;\n      const sc = JSON.stringify(['c', sel, convs]);\n      if (sc !== sigM) { sigM = sc; renderConvs(); }\n    } else if (sel && openNum) {\n      const tr = await api('GET', '/api/thread?account=' + sel + '&number=' + openNum + '&limit=80');\n      const list = tr.messages.reverse();\n      if ((tr.avatar || '') !== openAv) { openAv = tr.avatar || ''; renderHead(); }\n      api('POST', '/api/thread/read', { account: sel, number: openNum }).catch(() => {});\n      api('GET', '/api/presence?account=' + sel + '&number=' + openNum).then((r) => {\n        const el = $('pres');\n        if (el) el.textContent = { composing: 'typing...', recording: 'recording audio...', available: 'online' }[r.state] || '';\n      }).catch(() => {});\n      const sm = JSON.stringify(['t', sel, openNum, list.map((m) => [m.id, m.status, m.reaction, m.my_reaction, m.edited, m.deleted, m.body])]);\n      if (sm !== sigM) { sigM = sm; renderThread(list); }\n    } else if (sigM !== 'none') { sigM = 'none'; $('thread').replaceChildren(); }\n    lastErr = '';\n  } catch (e) {\n    if (e.message === 'unauthorized') { localStorage.removeItem('key'); key = ''; showLogin('That app key was not accepted.'); }\n    else if (e.message !== lastErr) { lastErr = e.message; toast(e.message, true); }\n  }\n}\n\nfunction select(id) {\n  sel = id; localStorage.setItem('sel', id); openNum = null; renderHead();\n  sigA = ''; sigM = '';\n  refresh();\n}\n\nasync function cmd(c, msg) {\n  try { await api('POST', '/api/accounts/' + sel + '/command', { command: c }); toast(msg); refresh(); }\n  catch (e) { toast(e.message, true); }\n}\nasync function del(a) {\n  if (!confirm('Delete ' + a.name + ' and all its messages?')) return;\n  try { await api('DELETE', '/api/accounts/' + a.id); delete qrs[a.id]; toast('Account deleted'); sigA = ''; sigM = ''; refresh(); }\n  catch (e) { toast(e.message, true); }\n}\n\n$('toggleadd').onclick = () => { const f = $('addform'); f.hidden = !f.hidden; if (!f.hidden) $('newname').focus(); };\n$('addform').onsubmit = async (ev) => {\n  ev.preventDefault();\n  const name = $('newname').value.trim() || 'WABaileys ' + (accounts.length + 1);\n  try {\n    const r = await api('POST', '/api/accounts', { name });\n    $('newname').value = ''; $('addform').hidden = true;\n    sel = r.id; localStorage.setItem('sel', sel);\n    toast(name + ' added. Scan its QR code to link it.');\n    sigA = ''; sigM = ''; refresh();\n  } catch (e) { toast(e.message, true); }\n};\n\nconst autosize = () => { const t = $('text'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 120) + 'px'; };\n$('text').addEventListener('input', autosize);\n$('text').addEventListener('keydown', (e) => {\n  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('composer').requestSubmit(); }\n});\n$('num').value = localStorage.getItem('num') || '';\n$('num').addEventListener('input', () => localStorage.setItem('num', $('num').value));\n\n$('attach').append(ic('clip'));\n$('attach').onclick = () => $('file').click();\n$('file').onchange = () => {\n  const f = $('file').files[0];\n  if (!f) return;\n  if (f.size > 20 * 1024 * 1024) { $('file').value = ''; return toast('File too large (max 20 MB)', true); }\n  attach = f; renderChip();\n};\nfunction renderChip() {\n  const c = $('attchip');\n  if (!attach && (editing || replyTo)) return renderBar();\n  if (!attach) { c.hidden = true; c.replaceChildren(); $('file').value = ''; return; }\n  c.hidden = false;\n  c.replaceChildren(h('button', { type: 'button', className: 'chip', title: 'Remove attachment', onclick: () => { attach = null; renderChip(); } },\n    ic('clip', 14), h('span', { textContent: attach.name + '  (click to remove)' })));\n}\n\n$('composer').onsubmit = async (ev) => {\n  ev.preventDefault();\n  const number = $('num').value.trim(), message = $('text').value.trim();\n  if (!sel) return toast('Add an account first', true);\n  if (!number || (!message && !attach)) return toast('Enter a recipient and a message', true);\n  const btn = $('send'); btn.disabled = true;\n  try {\n    if (editing) {\n      await api('POST', '/api/messages/edit', { id: editing.id, text: message });\n      editing = null; $('text').value = ''; autosize(); renderBar(); toast('Edited'); sigM = ''; refresh(); btn.disabled = !sel; return;\n    }\n    const body = { account: sel, number, message };\n    if (replyTo) body.reply_id = replyTo.id;\n    if (attach) {\n      const mime = attach.type || 'application/octet-stream';\n      const r = await fetch('/api/media?name=' + encodeURIComponent(attach.name) + '&mime=' + encodeURIComponent(mime), {\n        method: 'POST', headers: { 'x-api-key': key, 'content-type': 'application/octet-stream' }, body: attach,\n      });\n      const j = await r.json().catch(() => ({}));\n      if (!r.ok) throw new Error(j.error || 'Upload failed');\n      body.media_key = j.key; body.media_name = attach.name; body.media_mime = mime;\n      body.media_type = mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'document';\n    }\n    await api('POST', '/api/messages', body);\n    $('text').value = ''; autosize(); attach = null; replyTo = null; renderChip();\n    toast('Message queued');\n    const clean = number.replace(/\\D/g, '');\n    if (!openNum && clean) openChat(clean.length === 10 ? '91' + clean : clean); else refresh();\n  } catch (e) { toast(e.message, true); }\n  btn.disabled = !sel;\n};\n\n$('loginform').onsubmit = (ev) => {\n  ev.preventDefault();\n  key = $('key').value.trim();\n  localStorage.setItem('key', key);\n  $('loginerr').textContent = '';\n  start();\n};\nfunction showLogin(msg) {\n  clearInterval(timer);\n  $('loginerr').textContent = msg || '';\n  $('login').hidden = false; $('app').hidden = true;\n}\nfunction start() {\n  if (!key) return showLogin();\n  $('login').hidden = true; $('app').hidden = false;\n  refresh(); clearInterval(timer); timer = setInterval(refresh, 4000);\n}\n\n$('mark').append(ic('chat'));\n$('lmark').append(ic('chat'));\n$('toggleadd').append(ic('plus'));\n$('send').append(ic('send'));\nstart();\n</script>\n</body>\n</html>\n"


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
const SPECIAL = { location: 'Location', contact: 'Contact', poll: 'Poll' }   // messages whose body is JSON, not text
const COMMANDS = ['group_create', 'group_info', 'group_add', 'group_remove', 'group_promote', 'group_demote', 'group_rename', 'group_leave', 'group_invite', 'block', 'unblock', 'profile_get', 'profile_name', 'profile_status', 'profile_picture']
const DEFAULT_CC = '91'
// digits only; a bare 10-digit number gets the default country code so one person is always one chat
const norm = (s) => {
  s = String(s || '').trim()
  if (s.startsWith('g:')) return 'g:' + s.slice(2).replace(/[^0-9-]/g, '')   // group chat
  if (s === 'status') return 'status'                                         // status feed
  const n = s.replace(/\D/g, '')
  return n.length === 10 ? DEFAULT_CC + n : n
}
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
            db.prepare('DELETE FROM commands WHERE account_id = ?').bind(id),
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
        const sql = 'SELECT id, account_id, direction, number, body, status, error, created_at, media_key, media_type, media_name, media_mime, reply_text, reaction, my_reaction, edited, deleted, ptt, sender, sender_name FROM messages'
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
                  (SELECT a.media_key FROM avatars a WHERE a.account_id = m.account_id AND a.number = m.number) AS avatar,
                  (SELECT c.name FROM chat_meta c WHERE c.account_id = m.account_id AND c.number = m.number) AS name,
                  m.sender, m.sender_name, m.status
           FROM messages m
           WHERE m.account_id = ? AND m.id IN (SELECT MAX(id) FROM messages WHERE account_id = ? AND number != 'status' GROUP BY number)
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
          'SELECT id, account_id, direction, number, body, status, error, created_at, media_key, media_type, media_name, media_mime, reply_text, reaction, my_reaction, edited, deleted, ptt, sender, sender_name FROM messages WHERE account_id = ? AND number = ? ORDER BY id DESC LIMIT ?'
        ).bind(acc, num, limit).all()
        const av = await db.prepare('SELECT media_key FROM avatars WHERE account_id = ? AND number = ?').bind(acc, num).first()
        const nm = await db.prepare('SELECT name FROM chat_meta WHERE account_id = ? AND number = ?').bind(acc, num).first()
        return json({ messages: await decRows(env, results), avatar: av?.media_key || null, name: nm?.name || null })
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
        const r = await db.prepare('SELECT state, updated_at, last_seen FROM presence WHERE account_id = ? AND number = ?').bind(acc, num).first()
        let state = 'unknown'
        if (r) {
          const age = now - r.updated_at
          if (r.state === 'composing' || r.state === 'recording') state = age < 12000 ? r.state : 'available'
          else if (r.state === 'available' || r.state === 'paused') state = 'available'
          else if (r.state === 'unavailable') state = 'offline'
        }
        return json({ state, last_seen: r?.last_seen || null })
      }

      // ---------- groups and statuses (app side) ----------
      if (req.method === 'GET' && p === '/api/groups') {
        const acc = Number(url.searchParams.get('account')) || 0
        const { results } = await db.prepare("SELECT number, name FROM chat_meta WHERE account_id = ? AND number LIKE 'g:%' ORDER BY name").bind(acc).all()
        return json({ groups: results })
      }

      // statuses live for 24 hours: older ones are removed whenever the list is read
      if (req.method === 'GET' && p === '/api/statuses') {
        const acc = Number(url.searchParams.get('account')) || 0
        if (!acc) return json({ error: 'account required' }, 400)
        const { results: old } = await db.prepare("SELECT id, media_key FROM messages WHERE account_id = ? AND number = 'status' AND created_at < ? LIMIT 50")
          .bind(acc, now - 24 * 3600 * 1000).all()
        for (const o of old) if (o.media_key) await env.MEDIA.delete(o.media_key).catch(() => {})
        if (old.length) await db.prepare(`DELETE FROM messages WHERE id IN (${old.map(() => '?').join(',')})`).bind(...old.map((o) => o.id)).run()
        const { results } = await db.prepare(
          `SELECT m.id, m.direction, m.sender, m.sender_name, m.body, m.media_key, m.media_type, m.media_mime, m.media_name, m.status, m.error, m.created_at,
                  (SELECT c.name FROM chat_meta c WHERE c.account_id = m.account_id AND c.number = m.sender) AS name,
                  (SELECT a.media_key FROM avatars a WHERE a.account_id = m.account_id AND a.number = m.sender) AS avatar
           FROM messages m WHERE m.account_id = ? AND m.number = 'status' ORDER BY m.id`
        ).bind(acc).all()
        return json({ statuses: await decRows(env, results) })
      }

      // post a status: text (media_name holds the background colour) or a photo/video
      if (req.method === 'POST' && p === '/api/status/post') {
        const acc = await db.prepare('SELECT id FROM accounts WHERE id = ?').bind(Number(body.account)).first()
        if (!acc) return json({ error: 'unknown account' }, 400)
        const text = typeof body.text === 'string' ? body.text.slice(0, 700) : ''
        const mkey = body.media_key ? String(body.media_key) : null
        if (!mkey && !text.trim()) return json({ error: 'empty status' }, 400)
        let mtype = null, mname = null
        if (mkey) {
          if (!/^[0-9a-f-]{36}$/.test(mkey)) return json({ error: 'invalid media key' }, 400)
          const { value } = await env.MEDIA.getWithMetadata(mkey, 'arrayBuffer')
          if (!value) return json({ error: 'media expired or not found' }, 400)
          mtype = body.media_type === 'video' ? 'video' : 'image'
          mname = body.media_name ? String(body.media_name).slice(0, 120) : null
        } else {
          mname = /^#[0-9a-fA-F]{6}$/.test(body.bg || '') ? body.bg : '#075E54'
        }
        const r = await db.prepare(
          "INSERT INTO messages (account_id, direction, number, body, status, created_at, updated_at, media_key, media_type, media_name, media_mime) VALUES (?, 'out', 'status', ?, 'pending', ?, ?, ?, ?, ?, ?)"
        ).bind(acc.id, await enc(env, text), now, now, mkey, mtype, mname, body.media_mime ? String(body.media_mime).slice(0, 100) : null).run()
        return json({ ok: true, id: r.meta.last_row_id })
      }

      // ---------- location / contact card / poll ----------
      // body is JSON (encrypted like any text): location {lat,lng,name}, contact {name,vcard}, poll {q,options[],multi}
      if (req.method === 'POST' && p === '/api/messages/special') {
        const n = norm(body.number)
        const kind = String(body.kind || '')
        if (!SPECIAL[kind]) return json({ error: 'unknown message kind' }, 400)
        if (n === 'status' || !(n.startsWith('g:') ? n.length >= 8 && n.length <= 40 : n.length >= 10 && n.length <= 15)) return json({ error: 'invalid number' }, 400)
        const acc = await db.prepare('SELECT id FROM accounts WHERE id = ?').bind(Number(body.account)).first()
        if (!acc) return json({ error: 'unknown account' }, 400)
        let data
        if (kind === 'location') {
          const lat = Number(body.lat), lng = Number(body.lng)
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return json({ error: 'invalid location' }, 400)
          data = { lat, lng, name: String(body.name || '').slice(0, 100) }
        } else if (kind === 'contact') {
          const name = String(body.name || '').trim().slice(0, 80), vcard = String(body.vcard || '').slice(0, 2000)
          if (!name || !vcard.includes('BEGIN:VCARD')) return json({ error: 'invalid contact' }, 400)
          data = { name, vcard }
        } else {
          const q = String(body.q || '').trim().slice(0, 200)
          const options = (Array.isArray(body.options) ? body.options : []).map((o) => String(o).trim().slice(0, 80)).filter(Boolean).slice(0, 12)
          if (!q || options.length < 2) return json({ error: 'a poll needs a question and at least 2 options' }, 400)
          data = { q, options, multi: !!body.multi }
        }
        const r = await db.prepare(
          "INSERT INTO messages (account_id, direction, number, body, status, created_at, updated_at, media_type) VALUES (?, 'out', ?, ?, 'pending', ?, ?, ?)"
        ).bind(acc.id, n, await enc(env, JSON.stringify(data)), now, now, kind).run()
        return json({ ok: true, id: r.meta.last_row_id })
      }

      // ---------- one-off commands for the relay: groups, block, profile ----------
      if (req.method === 'POST' && p === '/api/commands') {
        const kind = String(body.kind || '')
        if (!COMMANDS.includes(kind)) return json({ error: 'unknown command' }, 400)
        const acc = await db.prepare('SELECT id FROM accounts WHERE id = ?').bind(Number(body.account)).first()
        if (!acc) return json({ error: 'unknown account' }, 400)
        const payload = JSON.stringify(body.payload && typeof body.payload === 'object' ? body.payload : {})
        if (payload.length > 4000) return json({ error: 'payload too large' }, 400)
        await db.prepare('DELETE FROM commands WHERE created_at < ?').bind(now - 24 * 3600 * 1000).run()
        const r = await db.prepare("INSERT INTO commands (account_id, kind, payload, created_at) VALUES (?, ?, ?, ?)").bind(acc.id, kind, payload, now).run()
        return json({ ok: true, id: r.meta.last_row_id })
      }

      const cm = p.match(/^\/api\/commands\/(\d+)$/)
      if (req.method === 'GET' && cm) {
        const c = await db.prepare('SELECT id, account_id, kind, status, result, error, created_at FROM commands WHERE id = ?').bind(Number(cm[1])).first()
        if (!c) return json({ error: 'not found' }, 404)
        let result = null
        try { result = c.result ? JSON.parse(c.result) : null } catch { /* keep null */ }
        if (c.status === 'sending' && now - c.created_at > 90000) {
          await db.prepare("UPDATE commands SET status = 'failed', error = 'The relay did not answer (is it running?)' WHERE id = ? AND status = 'sending'").bind(c.id).run()
          c.status = 'failed'; c.error = 'The relay did not answer (is it running?)'
        }
        if (c.status === 'pending' && now - c.created_at > 90000) {
          await db.prepare("UPDATE commands SET status = 'failed', error = 'The account is offline' WHERE id = ? AND status = 'pending'").bind(c.id).run()
          c.status = 'failed'; c.error = 'The account is offline'
        }
        // show names next to the numbers of group members
        if (c.kind === 'group_info' && result?.participants) {
          for (const pt of result.participants) {
            const nm = await db.prepare(
              "SELECT COALESCE((SELECT name FROM chat_meta WHERE account_id = ? AND number = ?), (SELECT sender_name FROM messages WHERE account_id = ? AND sender = ? AND sender_name IS NOT NULL ORDER BY id DESC LIMIT 1)) AS n"
            ).bind(c.account_id, pt.number, c.account_id, pt.number).first()
            if (nm?.n) pt.name = nm.n
          }
        }
        return json({ status: c.status, result, error: c.error || null })
      }

      if (req.method === 'POST' && p === '/api/messages') {
        const n = norm(body.number)
        const msg = typeof body.message === 'string' ? body.message : ''
        const mkey = body.media_key ? String(body.media_key) : null
        if (n === 'status') return json({ error: 'use /api/status/post' }, 400)
        if (n.startsWith('g:') ? n.length < 8 || n.length > 40 : n.length < 10 || n.length > 15) return json({ error: 'invalid number' }, 400)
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
          if (rm) { replyId = rm.id; replyWa = rm.wa_id; replyText = (SPECIAL[rm.media_type] || (await dec(env, rm.body)) || ({ image: 'Photo', video: 'Video', audio: 'Audio' }[rm.media_type] || 'File')).slice(0, 120) }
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
                      (SELECT q.direction FROM messages q WHERE q.wa_id = messages.reply_wa_id AND q.account_id = messages.account_id LIMIT 1) AS reply_dir,
                      (SELECT q.sender FROM messages q WHERE q.wa_id = messages.reply_wa_id AND q.account_id = messages.account_id LIMIT 1) AS reply_sender
               FROM messages WHERE id IN (${idl.map(() => '?').join(',')}) ORDER BY id`
            ).bind(...idl).all()
            jobs = await decRows(env, res.results)
            // a status is shown only to people we chat with: hand the relay that list
            for (const aid of new Set(jobs.filter((j) => j.number === 'status').map((j) => j.account_id))) {
              const { results: rc } = await db.prepare(
                "SELECT DISTINCT number FROM messages WHERE account_id = ? AND number != 'status' AND number NOT LIKE 'g:%' LIMIT 500").bind(aid).all()
              for (const j of jobs) if (j.number === 'status' && j.account_id === aid) j.recipients = rc.map((x) => x.number)
            }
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
              `SELECT a.id, a.account_id, a.number, a.kind, a.text, m.wa_id, m.direction, m.sender
               FROM actions a JOIN messages m ON m.id = a.target_id WHERE a.id IN (${il.map(() => '?').join(',')}) ORDER BY a.id`
            ).bind(...il).all()).results
            for (const a of actions) if (a.kind === 'edit') a.text = await dec(env, a.text)
          }
        }
        let commands = []
        if (online.length) {
          const phc = online.map(() => '?').join(',')
          await db.prepare("UPDATE commands SET status = 'failed', error = 'The relay did not answer' WHERE status = 'sending' AND created_at < ?").bind(now - 120000).run()
          const cr = await db.prepare(
            `UPDATE commands SET status = 'sending' WHERE id IN (SELECT id FROM commands WHERE status = 'pending' AND account_id IN (${phc}) ORDER BY id LIMIT 10) RETURNING id, account_id, kind, payload`
          ).bind(...online).all()
          commands = cr.results.map((c) => { let pl = {}; try { pl = JSON.parse(c.payload || '{}') } catch { } return { id: c.id, account_id: c.account_id, kind: c.kind, payload: pl } })
        }
        await db.prepare('DELETE FROM presence_watch WHERE until < ?').bind(now).run()
        const { results: watch } = await db.prepare('SELECT account_id, number FROM presence_watch').all()
        return json({ accounts, jobs, watch, actions, commands })
      }

      // numbers whose picture was never checked, or last checked more than 3 days ago
      if (req.method === 'POST' && p === '/api/relay/avatar-todo') {
        const { results } = await db.prepare(
          `SELECT x.account_id, x.number FROM (
             SELECT DISTINCT account_id, number FROM messages WHERE direction = 'in' AND number != 'status' AND number NOT LIKE 'g:%'
             UNION
             SELECT DISTINCT account_id, sender AS number FROM messages WHERE number = 'status' AND sender IS NOT NULL AND sender != ''
           ) x LEFT JOIN avatars a ON a.account_id = x.account_id AND a.number = x.number
           WHERE a.checked_at IS NULL OR a.checked_at < ? LIMIT 5`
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
        const prev = await db.prepare('SELECT last_seen FROM presence WHERE account_id = ? AND number = ?').bind(Number(body.account), num).first()
        const st = String(body.state).slice(0, 20)
        const ls = body.last_seen ? Number(body.last_seen) * (Number(body.last_seen) < 1e11 ? 1000 : 1) : (st === 'unavailable' ? now : prev?.last_seen ?? null)
        await db.prepare('INSERT OR REPLACE INTO presence (account_id, number, state, updated_at, last_seen) VALUES (?, ?, ?, ?, ?)')
          .bind(Number(body.account), num, st, now, ls).run()
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/relay/status') {
        if (!['sent', 'failed'].includes(body.status)) return json({ error: 'bad status' }, 400)
        await db.prepare("UPDATE messages SET status = ?, error = ?, updated_at = ?, wa_id = COALESCE(?, wa_id) WHERE id = ? AND direction = 'out'")
          .bind(body.status, body.error ? String(body.error).slice(0, 300) : null, now, body.wa_id ? String(body.wa_id).slice(0, 80) : null, Number(body.id)).run()
        return json({ ok: true })
      }

      if (req.method === 'POST' && p === '/api/relay/command-done') {
        await db.prepare("UPDATE commands SET status = ?, result = ?, error = ? WHERE id = ?")
          .bind(body.ok ? 'done' : 'failed', body.result ? JSON.stringify(body.result).slice(0, 60000) : null, body.error ? String(body.error).slice(0, 300) : null, Number(body.id)).run()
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
        const raw = String(body.number || '')
        const inNum = raw === 'status' ? 'status' : raw.startsWith('g:') ? norm(raw) : raw.replace(/\D/g, '')
        if (!inNum) return json({ error: 'bad number' }, 400)
        const inAcc = await db.prepare('SELECT id FROM accounts WHERE id = ?').bind(Number(body.account)).first()
        if (!inAcc) return json({ error: 'unknown account' }, 400)
        const snd = body.sender ? String(body.sender).replace(/\D/g, '').slice(0, 20) : null
        await db.prepare(
          "INSERT INTO messages (account_id, direction, number, body, status, created_at, updated_at, media_key, media_type, media_name, media_mime, wa_id, reply_wa_id, reply_text, ptt, sender, sender_name) VALUES (?, 'in', ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(inAcc.id, inNum, await enc(env, String(body.body || '').slice(0, 4000)), now, now,
          body.media_key || null, body.media_type || null, body.media_name || null, body.media_mime || null,
          body.wa_id ? String(body.wa_id).slice(0, 80) : null, body.reply_wa_id ? String(body.reply_wa_id).slice(0, 80) : null,
          body.reply_text ? await enc(env, String(body.reply_text).slice(0, 120)) : null, body.ptt ? 1 : 0,
          snd, body.sender_name ? String(body.sender_name).slice(0, 60) : null).run()
        if (inNum !== 'status' && body.chat_name) {   // contact name (DM) or group subject
          await db.prepare('INSERT OR REPLACE INTO chat_meta (account_id, number, name, updated_at) VALUES (?, ?, ?, ?)')
            .bind(inAcc.id, inNum, String(body.chat_name).slice(0, 80), now).run()
        }
        return json({ ok: true })
      }

      // the groups this account is in (so you can start a chat in a group before anyone wrote)
      if (req.method === 'POST' && p === '/api/relay/groups') {
        const accId = Number(body.account)
        if (!accId || !Array.isArray(body.groups)) return json({ error: 'bad groups' }, 400)
        for (const g of body.groups.slice(0, 300)) {
          const gid = norm('g:' + String(g.id || '').split('@')[0])
          if (gid.length < 8) continue
          await db.prepare('INSERT OR REPLACE INTO chat_meta (account_id, number, name, updated_at) VALUES (?, ?, ?, ?)')
            .bind(accId, gid, String(g.name || '').slice(0, 80), now).run()
        }
        return json({ ok: true })
      }
    } catch (e) {
      return json({ error: e.message }, 500)
    }
    return json({ error: 'not found' }, 404)
  },
}
