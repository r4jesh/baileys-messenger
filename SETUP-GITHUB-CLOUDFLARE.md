# GitHub + Cloudflare setup

Cloudflare hosts only the Worker + D1 database + web panel.
The Baileys relay (index.js) must keep running on Termux/PC/VPS - it cannot run on Workers.

## 1. Cloudflare (one time, in the dashboard)
1. Storage & Databases > D1 > Create database > name: `wa-messenger`
2. Open it > Console > paste the contents of `worker/schema.sql` > Execute
   (schema.sql DROPS tables - run it only once, never again on live data)
3. Copy the Database ID and put it in `worker/wrangler.toml` (`database_id`)
4. My Profile > API Tokens > Create Token > template "Edit Cloudflare Workers"
   (add permission: Account > D1 > Edit). Copy the token.
5. Copy your Account ID (Workers & Pages overview page, right side).

## 2. GitHub
1. Create a new PRIVATE repo, e.g. `baileys-messenger`
2. Upload/push all files (never commit `.env` or `auth/`)
3. Repo > Settings > Secrets and variables > Actions > New repository secret:
   - CLOUDFLARE_API_TOKEN
   - CLOUDFLARE_ACCOUNT_ID
   - APP_KEY      (password for the panel / Android app - make it long)
   - RELAY_KEY    (password for the relay - must match RELAY_KEY in relay .env)
4. Actions tab > "Deploy Cloudflare Worker" > Run workflow
   (afterwards every push that changes worker/ deploys automatically)

## 3. Connect the relay
Worker URL = https://wa-messenger.<your-subdomain>.workers.dev (shown in the Actions log / dashboard)
Put it in the relay `.env` as WORKER_URL, with the same RELAY_KEY, then `bash start.sh`.
Open the Worker URL in a browser, enter APP_KEY, add an account, scan the QR.

## Git commands (PC or Termux)
git init -b main
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/<you>/baileys-messenger.git
git push -u origin main
