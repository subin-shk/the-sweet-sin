# The Sweet Sin

Online bakery storefront with ordering and an admin dashboard.

- **Shop** (`/`): the menu, a basket ("your box"), and checkout. Customers give their name, phone, pickup or delivery, and a date. There is no online payment: you call to confirm, and they pay on pickup or delivery.
- **Admin** (`/admin`): sign in with the admin password to:
  - see new orders and move them through *New → Confirmed → Ready → Completed* (or *Cancelled*), set the final total, and keep private notes
  - add, edit, reorder, hide or delete menu items, upload photos, set prices, tags, and mark items sold out
  - change contact details (Instagram, WhatsApp, email), currency, the delivery note, and pause ordering
  - get an email for every new order (Settings → Order alerts)

Built with React + Vite (frontend), Express (API), and SQLite / Turso (database).

## Run it locally

Needs Node.js 22.9 or newer.

```bash
npm install
npm run dev
```

- Shop: http://localhost:5173
- Admin: http://localhost:5173/admin (password `sweetsin` in development, unless you set one in `.env`)

## Go live (free)

The shop runs on **Render**'s free plan, with everything it stores (menu, orders, settings, photos) in a free **Turso** database. Order alerts are emailed through **Brevo**'s free plan. None of the three asks for a card.

Free Render servers wipe their own disk on every restart, which is why the data lives in Turso. They also block ordinary email sending (SMTP), which is why alerts go through Brevo's web API.

### 1. Database (Turso)

1. Sign up at https://turso.tech (signing in with GitHub is easiest).
2. Create a database. Pick a location near Nepal, such as Mumbai or Singapore.
3. Copy two things from the database page:
   - its **URL**, which starts with `libsql://`
   - a **token**: create one there (**Create token**, with read and write access)

The first time the shop starts, it fills the empty database with the starting menu.

### 2. Order alert emails (Brevo)

1. Sign up at https://www.brevo.com with the email address that should send the alerts.
2. Under **Senders, domains & dedicated IPs → Senders**, add that address and confirm the code Brevo emails you.
3. Under **SMTP & API → API keys**, create an API key and copy it.

### 3. The site (Render)

1. Sign up at https://render.com with your GitHub account.
2. Choose **New → Blueprint**, then pick this repository. Render reads `render.yaml` and asks for:
   - `ADMIN_PASSWORD`: a password only you know, at least 12 characters
   - `DATABASE_URL` and `DATABASE_AUTH_TOKEN`: from step 1
   - `BREVO_API_KEY`: from step 2
   - `BREVO_FROM`: e.g. `The Sweet Sin <you@gmail.com>`, using the address you confirmed in Brevo
   - `SITE_URL`: leave it empty for now
3. Press **Apply**. The first build takes a few minutes. Your shop is then live at an address like `https://the-sweet-sin.onrender.com`.
4. Put that address in `SITE_URL` (**Environment** tab), so alert emails link back to admin. Saving restarts the shop.
5. Open `/admin`, sign in, go to **Settings → Order alerts**, enter the address that should receive orders, save, and press **Send test email**. If it doesn't arrive, check spam and mark it "Not spam".

Every push to GitHub redeploys the site by itself.

### Keep it awake (recommended)

A free Render server goes to sleep after 15 minutes without visitors. The next visitor then waits up to a minute for the shop to load. To avoid that, have a free monitor visit it every 10 minutes:

1. Sign up at https://cron-job.org (free).
2. Create a job for `https://<your-address>/api/health`, every 10 minutes.

Render's free plan includes 750 hours a month, which is enough to stay awake all month for this one site.

### Your own domain (optional)

In Render, open **Settings → Custom domains**, add the domain and follow its DNS steps. Then update `SITE_URL`.

### Running somewhere else

The same code runs on any Node 22 host. Leave out `DATABASE_URL` and it keeps a local database file in `DATA_DIR`, which must then be on a disk that survives restarts (a VPS, or a paid plan with a disk or volume). Build and start with:

```bash
npm install --include=dev   # the build tools are dev dependencies
npm run build
NODE_ENV=production npm start
```

`ADMIN_PASSWORD` (12+ characters) and `SESSION_SECRET` (32+ characters) are required in production. See `.env.example` for all settings.

### Order alerts: more about email

- **Gmail instead of Brevo** works anywhere that allows SMTP (not Render's free plan). Turn on 2-Step Verification, create an App Password at https://myaccount.google.com/apppasswords, then set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER` (your Gmail), `SMTP_PASS` (the app password) and `SMTP_FROM`.
- **Backups:** set up more than one account (`SMTP_*`, `SMTP2_*`, `SMTP3_*`, then Brevo) and each alert goes through the first one that works.
- **Retries:** if every account fails, the server tries again after 1, 5 and 15 minutes. Either way the order is saved and waiting in admin, and errors go to the server log (Render → **Logs**).
- **Send test email** in admin tests each account separately.

### Security

- Serve the site over **https** only (Render does this for you). In production the admin cookie is https-only, and browsers are told to always use https.
- `TRUST_PROXY`: how many proxies sit in front of the server, so the rate limits see each visitor's real address. The default `1` suits Render, Railway, Fly.io or a VPS behind nginx. Use `0` if the server faces the internet directly.
- Lost a phone, or signed in to admin on someone else's computer? **Settings → Security → Sign out on all devices.** Changing `ADMIN_PASSWORD` also signs everyone out.
- Other websites can't send requests to the API, uploaded files are checked to be real photos, and the site sends a strict Content-Security-Policy. Wrong-password attempts, orders and API calls are rate-limited.

### Backups

With Turso, the database dashboard keeps point-in-time backups. With a local database file, back up the `DATA_DIR` folder.

## Project layout

```
server/        Express API, database schema (db.js), starting menu (seed.js), admin auth, email
src/site/      The shop (React)
src/admin/     The admin dashboard (React, loaded only on /admin)
src/styles/    site.css (the shop's design), checkout.css, admin.css
public/images/ Photos bundled with the site
tests/         API tests (npm test)
render.yaml    Free hosting setup for Render
```

## Tests

```bash
npm test
```
