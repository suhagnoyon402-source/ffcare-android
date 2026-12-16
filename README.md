# FF Player Support — Cloudflare Pages

A responsive support portal + admin console. Backend runs in a Cloudflare Pages Advanced Mode Worker and uses Cloudflare D1. Email verification and notifications use Resend.

## What is included
- \`dist/index.html\` — required main entry file.
- \`dist/assets/\` — responsive UI, styles and client-side app.
- \`dist/_worker.js\` — Pages Advanced Mode API worker.
- \`dist/_routes.json\` — sends API and page requests through the worker.
- \`schema.sql\` — D1 database schema.
- \`wrangler.toml\` — Pages project and D1 binding example.

## Deploy (full backend)

**Direct Upload note:** Cloudflare Pages dashboard drag-and-drop does not configure D1 bindings or secrets for you. Uploading the \`dist\` folder alone is not enough to activate the complete backend. Use Wrangler Direct Upload (still Cloudflare Pages Direct Upload) so the \`_worker.js\` is deployed, then bind D1 and secrets in the dashboard.

1. Install Node.js 20+ and Wrangler:
   \`\`\`bash
   npm install -g wrangler
   wrangler login
   \`\`\`
2. Create a Pages project:
   \`\`\`bash
   wrangler pages project create ff-player-support
   \`\`\`
3. Create a D1 database:
   \`\`\`bash
   wrangler d1 create ff-support-db
   \`\`\`
   Copy the returned \`database_id\` into \`wrangler.toml\` in place of \`REPLACE_WITH_YOUR_D1_DATABASE_ID\`.
4. Initialize the database:
   \`\`\`bash
   wrangler d1 execute ff-support-db --file=./schema.sql
   \`\`\`
   For a remote database, add \`--remote\` to that command.
5. In Cloudflare Dashboard → Workers & Pages → your Pages project → Settings → Functions → D1 database bindings, add binding **DB** and select \`ff-support-db\`. Also add these Worker secrets/variables:
   - \`ADMIN_SETUP_TOKEN\` (secret): long random one-time setup token.
   - \`RESEND_API_KEY\` (secret): Resend API key.
   - \`FROM_EMAIL\` (variable): verified sender, e.g. \`Support <support@your-domain.example>\`.
6. Deploy the \`dist\` directory with Wrangler:
   \`\`\`bash
   npx wrangler pages deploy ./dist --project-name ff-player-support
   \`\`\`
   \`dist\` is the upload directory. Keep \`_worker.js\` and \`_routes.json\` inside it.
7. Create the first admin **once**. Replace values with your deployment URL and secrets:
   \`\`\`bash
   curl -X POST https://YOUR-PAGES-DOMAIN/api/admin/setup \
     -H "Content-Type: application/json" \
     -d '{"setupToken":"YOUR_ADMIN_SETUP_TOKEN","email":"admin@your-domain.com","password":"USE-A-LONG-RANDOM-PASSWORD-14-CHARS-MIN"}'
   \`\`\`
   After successful setup, remove/rotate \`ADMIN_SETUP_TOKEN\` in the Cloudflare dashboard. The setup endpoint is one-time only.
8. Open your site → **ADMIN LOGIN**.

## Email setup
Create a Resend account, verify your sending domain, create an API key, and configure \`RESEND_API_KEY\` and \`FROM_EMAIL\`. Without these, requests still save, but email verification codes cannot be delivered and user tracking cannot be completed. Configure Resend before public launch.

## Local preview
The UI can be previewed as static files, but API actions require Cloudflare Pages + D1. For local full-stack development:
\`\`\`bash
npx wrangler pages dev ./dist
\`\`\`
Configure the D1 binding in Wrangler and use local D1 migrations as needed.

## Security and operational notes
- No password, OTP, recovery code, or social login credential fields are collected.
- Admin passwords are PBKDF2-hashed; admin and tracking sessions are HttpOnly, Secure, SameSite=Strict cookies. Tracking requires an email OTP.
- User tracking exposes only the request summary and admin response. Internal notes and player details are admin-only.
- Status and history are persisted in D1. The 15-minute timer is calculated from the server-stored ISO response deadline; expiry never changes status.
- Admin dashboard polls every 10 seconds for updates. This is near-real-time polling, not WebSocket push.
- Add Cloudflare Turnstile, per-IP rate limiting/WAF rules, backups, monitoring and a privacy policy before a high-traffic public launch. Set your own retention policy for personal data.
- This project is a third-party community support portal, not an official Garena/Free Fire service. Do not imply official affiliation.
