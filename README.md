# NPCraft Hosting – Vercel edition

Static site in `public/`, API as one Vercel serverless function (`app.js`, auto-detected by Vercel as Express), data in Turso (hosted SQLite, free tier).

## Deploy (all free tiers)
1. **Turso**: sign up at turso.tech, create a database (pick the region nearest your customers). Copy its URL (`libsql://...`) and create a token (Dashboard > database > Create Token, or `turso db tokens create <name>`).
2. **GitHub**: create a repo and push this folder (`.env` is git-ignored; never commit secrets).
3. **Vercel**: Add New > Project > import the repo. Root Directory `./`. Leave build command and output directory EMPTY (Vercel detects Express automatically; `public/` is served as static files).
4. **Environment variables** (Project > Settings > Environment Variables): everything in `.env.example`
   (`JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `TURSO_URL`, `TURSO_TOKEN`, `BASE_URL`, payment keys). Redeploy after saving.
5. Open your `*.vercel.app` URL. Admin panel: `/#admin`. Tables and default plans are created automatically on the first request.
6. Optional: add your own domain in Vercel > Domains and update `BASE_URL` (needed for eSewa/Khalti callbacks).

## Local test
`npm install`, copy `.env.example` to `.env` (leave TURSO_URL empty to use a local file), `npm run dev`.

## Notes
- Payments: eSewa and Khalti are automatic; UPI/Razorpay link/Paytm/IME Pay/Fonepay/bank are manual (edit the `PAY` block in `public/index.html`).
- Use sandbox keys first, then switch `KHALTI_BASE` / `ESEWA_URL` / keys to live.
- Brute-force protection is stored in the database (serverless has no shared memory). Vercel also offers a free Firewall/rate-limit rule in the dashboard; add one for /api/login.
