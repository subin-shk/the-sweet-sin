# The Sweet Sin

Online bakery storefront with ordering and an admin dashboard.

- **Shop** (`/`): the menu, a basket ("your box"), and checkout. Customers give their name, phone, pickup or delivery, and a date. There is no online payment: you call to confirm, and they pay on pickup or delivery.
- **Admin** (`/admin`): sign in with the admin password to:
  - see new orders and move them through *New → Confirmed → Ready → Completed* (or *Cancelled*), set the final total, and keep private notes
  - add, edit, reorder, hide or delete menu items, upload photos, set prices, tags, and mark items sold out
  - change contact details (Instagram, WhatsApp, email), currency, the delivery note, and pause ordering
  - get an email for every new order (Settings → Order alerts)

Built with React + Vite (frontend), Express (API), and SQLite (database).

## Run it locally

Needs Node.js 22.9 or newer.

```bash
npm install
npm run dev
```

- Shop: http://localhost:5173
- Admin: http://localhost:5173/admin (password `sweetsin` in development, unless you set one in `.env`)

## Go live

1. Copy `.env.example` to `.env` and set:
   - `ADMIN_PASSWORD`: a long password only you know (at least 12 characters, or the server won't start)
   - `SESSION_SECRET`: a long random string (at least 32 characters)
   - `DATA_DIR`: where the database and uploaded photos are kept. **This must be on a persistent disk**, or orders and photos disappear when the server restarts.
2. Build and start:

   ```bash
   npm install --include=dev   # the build tools are dev dependencies
   npm run build
   NODE_ENV=production npm start
   ```

### Order alert emails

New orders can be emailed to you the moment they're placed. The server needs an email account to send from:

1. In `.env`, fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` (see `.env.example`), plus `SITE_URL` so the email links back to admin.
   - **Gmail:** turn on 2-Step Verification for the account, create an App Password at https://myaccount.google.com/apppasswords, and use `smtp.gmail.com`, port `465`, your Gmail address, and the app password (not your normal password).
2. Restart the server.
3. In `/admin` → **Settings** → **Order alerts**, enter the address that should receive orders, save, and press **Send test email**.

**Backup account (recommended).** Add a second account as `SMTP2_*` (and optionally a third as `SMTP3_*`). Every alert goes through the main account; if that fails, the backup sends it instead. Use a different provider for the backup, so one outage can't stop both. Brevo's free plan is a good choice: sign up at brevo.com, open *SMTP & API → SMTP keys*, and use `smtp-relay.brevo.com`, port `587`, your Brevo login and the SMTP key.

If every account fails, the server tries again after 1, 5 and 15 minutes. Either way the order is saved and waiting in admin, and errors are written to the server log. **Send test email** in admin tests each account separately, so you'll know the backup works before you need it.

The server listens on `PORT` (default 3001) and serves both the shop and the API. It works on any host that runs a Node server with a persistent disk: a VPS, Render (with a disk), Railway (with a volume), Fly.io (with a volume).

### Security

- Serve the site over **https** only (every host above does this for you). In production the admin cookie is https-only, and browsers are told to always use https.
- `TRUST_PROXY`: how many proxies sit in front of the server, so the rate limits see each visitor's real address. The default `1` suits Render, Railway, Fly.io or a VPS behind nginx. Use `0` if the server faces the internet directly.
- Lost a phone, or signed in to admin on someone else's computer? **Settings → Security → Sign out on all devices.** Changing `ADMIN_PASSWORD` also signs everyone out.
- Other websites can't send requests to the API, uploaded files are checked to be real photos, and the site sends a strict Content-Security-Policy. Wrong-password attempts, orders and API calls are rate-limited.

Back up the `DATA_DIR` folder. It holds everything: `sweet-sin.db` (menu, orders, settings) and `uploads/` (photos).

## Project layout

```
server/        Express API, SQLite schema, starting menu (seed.js), admin auth
src/site/      The shop (React)
src/admin/     The admin dashboard (React, loaded only on /admin)
src/styles/    site.css (the shop's design), checkout.css, admin.css
public/images/ Photos bundled with the site
tests/         API tests (npm test)
```

## Tests

```bash
npm test
```
