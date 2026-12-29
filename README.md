# The Sweet Sin

An online bakery shop with ordering, plus an admin dashboard to run it from a phone.

**Live:** [the-sweet-sin.onrender.com](https://the-sweet-sin.onrender.com)

- [What it does](#what-it-does)
- [Run it locally](#run-it-locally)
- [Go live for free](#go-live-for-free)
- [Scheduled tasks](#scheduled-tasks)
- [Order alerts](#order-alerts)
- [Settings reference](#settings-reference)
- [Backups](#backups)
- [Security](#security)
- [Project layout](#project-layout)
- [License](#license)

## What it does

**Shop (`/`).** Customers browse the menu, fill a basket and check out with their name, phone, pickup or delivery, and a date. There is no online payment: you call to confirm, and they pay on pickup or delivery.

**Admin (`/admin`).** Your password opens three tabs. You can also give staff their own passwords (**Settings → Staff logins**), which open only Orders:

- **Orders:** a table like a spreadsheet: tap a heading to sort, filter by status or by date and time, and tap a row to edit everything in it. Orders still to do are split by day. Phones show short blocks instead of the table. Move each order through *New → Confirmed → Ready → Sold*, or cancel it. **Add order** records one taken by phone, on Instagram or in person; only the item is needed. Each order can record when and how it was paid. **Bill or receipt** on an order makes one with the logo (`public/logo/`), to print, save as a PDF or send as a JPG picture. **Export** (owner only) downloads every order as a CSV that opens in Excel. **Overdue** lists orders whose day has passed but aren't sold or cancelled. Call or WhatsApp the customer, set the final total, and keep private notes. Each order shows who changed it. The **Baking list** adds up what to make for each day.
- **Menu items:** add, edit, reorder, hide or delete items. Upload photos, set prices and sizes, and mark things sold out. **Sections** renames, orders and adds menu sections.
- **Settings**, one small page per topic:
  - *Your shop page:* name and logo, colours and lettering, words, photos, which parts show, an announcement, the link preview (for WhatsApp and Facebook), and contact details.
  - *Orders:* pause orders, open days, holidays, days of notice, most orders per day, delivery prices (by phone, fixed, per area, free or pickup only), currency, order alerts, and a morning summary.
  - *People and safety:* staff logins, saving and restoring backups, and signing out everywhere.

**Built with** React and Vite, Express 5, and SQLite (a local file in development, hosted on Turso when live).

## Run it locally

You need Node.js 22.9 or newer.

```bash
git clone https://github.com/subin-shk/the-sweet-sin.git
cd the-sweet-sin
npm install --include=dev
npm run dev
```

- Shop: http://localhost:5173
- Admin: http://localhost:5173/admin (the password is `sweetsin` unless `.env` sets another)

It works without a `.env` file. The database is created in `data/` with a starting menu. To change any settings, copy `.env.example` to `.env`, then edit or remove every example value.

> **Careful:** if `.env` contains the live `DATABASE_URL`, your local copy reads and changes the real shop's data.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the API and the site, reloading as you edit |
| `npm test` | Runs all the automated tests |
| `npm run build` | Builds the site into `dist/` |
| `npm start` | Serves the API and the built site on one port |
| `npm run restore -- file.json` | Puts a backup into an empty database (see [Backups](#backups)) |

## Go live for free

The setup uses three free plans:

| Service | Used for | Why |
|---|---|---|
| [Render](https://render.com) | Running the site | Reads its setup from `render.yaml` |
| [Turso](https://turso.tech) | Menu, orders, settings and photos | Render's free servers wipe their disk on every restart |
| [Brevo](https://www.brevo.com) | Order alert emails (optional) | Render's free plan blocks normal email sending (SMTP) |

### 1. Create the database (Turso)

1. Sign up and create a database, in a location near your customers.
2. Copy its **URL**, which starts with `libsql://`.
3. Create a **token** with read and write access, and copy it.

The shop adds the starting menu the first time it runs.

### 2. Set up email (Brevo)

1. Sign up, then add the address that will send the alerts as a **sender** and confirm it.
2. Create an **API key** under **SMTP & API**, and copy it.

### 3. Deploy the site (Render)

1. Sign up with the GitHub account that can access this repository.
2. Choose **New → Blueprint** and pick the repository.
3. Fill in the values Render asks for:

   | Name | Value |
   |---|---|
   | `ADMIN_PASSWORD` | A password only you know, at least 12 characters |
   | `DATABASE_URL`, `DATABASE_AUTH_TOKEN` | From step 1 |
   | `BREVO_API_KEY` | From step 2 |
   | `BREVO_FROM` | `The Sweet Sin <you@example.com>`, using your confirmed sender |
   | `SITE_URL` | Leave empty for now |

4. Press **Apply** and wait for the first build.
5. Copy the shop's new address into `SITE_URL` on the **Environment** tab. Alert emails and link previews use it.

### 4. Finish in admin

1. Open `/admin` and sign in.
2. Under **Menu items**, add your prices. Items without one show as "Price coming soon".
3. Under **Settings**, fill in your contact details and [turn on order alerts](#order-alerts).

### Publishing changes

With **Settings → Auto-Deploy** set to **On Commit**, Render publishes every push. If a push doesn't appear, use **Manual Deploy → Deploy latest commit**.

### Scheduled tasks

The live server runs these by itself (`server/jobs.js`). There is nothing to set up. They don't run with `npm run dev`.

- **Keep awake:** free Render servers sleep after 15 minutes without visitors, so the server visits its own address every 5 minutes. One always-on service uses about 744 of Render's 750 free hours a month, so a second free service on the same account would run out.
- **Morning summary:** sent at 7:00 Nepal time (see [Order alerts](#morning-summary)). If the server was down then, it goes out later, until noon.
- **Backup reminder:** added to the owner's Monday summary when the last full backup is over 30 days old.

If the server does go to sleep, it can't wake itself; the next visitor wakes it. For extra safety, have a free monitor such as [cron-job.org](https://cron-job.org) visit `https://<your-address>/api/health` every 10 minutes.

### Use your own domain

Add it in Render under **Settings → Custom Domains**, follow the DNS steps, then update `SITE_URL`.

### Host it somewhere else

Any host with Node.js 22.9 or newer works:

```bash
npm ci --include=dev
npm run build
NODE_ENV=production npm start
```

Set `ADMIN_PASSWORD` and `SESSION_SECRET` first; the server won't start in production without them. If you leave out `DATABASE_URL`, make sure `DATA_DIR` is on a disk that survives restarts.

## Order alerts

Every order is saved in admin, even if an alert fails. Set up alerts in **Settings → Order alerts**.

### Phone notifications

Turn these on separately on each device. The server needs no extra setup.

Tap **Get the app** near the top of `/admin` (also in Settings → Order alerts) for iPhone, Android and Mac/PC buttons. Android, and Chrome or Edge on a computer, can install straight from the button; iPhone shows these steps, because Apple only allows adding it by hand.

- **iPhone** (iOS 16.4 or newer): open `/admin` in Safari and tap **Share → Add to Home Screen**. Open the new **Orders** app, sign in, and tap **Turn on notifications**.
- **Android or computer:** open `/admin` in a browser that supports notifications, such as Chrome, and press **Turn on notifications**.

Then press **Send me a test** to check.

### Morning summary

At 7:00 Nepal time, everyone with notifications on gets the day's orders: how much to make today and tomorrow, and how many orders still need a call. It is also emailed to the address below. Quiet days send nothing. The owner can turn it off in **Settings → Order alerts**.

### Email

Enter the address that should receive orders (separate several with commas), save, and press **Send me a test email**. If nothing arrives, check Spam.

- **Sending through Gmail:** this works on hosts that allow SMTP, so not on Render's free plan. Create an [App Password](https://myaccount.google.com/apppasswords) and use it in the `SMTP_*` settings.
- **Backup accounts:** the server tries `SMTP_*`, `SMTP2_*`, `SMTP3_*`, then Brevo, and stops at the first that works.
- **Retries:** if they all fail, it tries again after 1, 5 and 15 minutes. Errors appear in the server log.

## Settings reference

Set these in `.env` locally, or on the **Environment** tab in Render. `.env.example` has examples.

| Name | Needed | What it does |
|---|---|---|
| `ADMIN_PASSWORD` | In production | Admin password, at least 12 characters |
| `SESSION_SECRET` | In production | Random text, at least 32 characters. Render generates it for you |
| `DATABASE_URL` | On Render | Turso address. Without it, a local file is used |
| `DATABASE_AUTH_TOKEN` | With Turso | Turso token |
| `DATA_DIR` | No | Folder for the local database file. Default `data` |
| `PORT` | No | API port. Default `3001` |
| `SITE_URL` | No | The shop's public address, for alert emails, link previews and [keeping awake](#scheduled-tasks) (on Render, its own address is used for that) |
| `BREVO_API_KEY`, `BREVO_FROM` | No | Sends alert emails through Brevo |
| `SMTP_HOST`, `_PORT`, `_USER`, `_PASS`, `_FROM` | No | Sends alert emails through SMTP. `SMTP2_*` and `SMTP3_*` are backups |
| `TRUST_PROXY` | No | Number of proxies in front of the server. Default `1`, which suits Render. Use `0` if there are none |

## Backups

**Settings → Backup** saves everything (orders, menu, photos, settings) to one file, or the orders for Excel. Passwords, staff logins and phones are left out.

**Settings → Backup → Restore from a backup** puts one back (owner only, up to 60 MB). It checks the file, saves a copy of the current shop to the owner's downloads, then replaces the orders, menu, photos and settings all at once. Staff logins and phones stay as they are.

To restore into a different database, for example after losing the first one, point `DATABASE_URL` and `DATABASE_AUTH_TOKEN` at a new, empty database and run `npm run restore -- shop-backup.json`. It refuses a database that already has orders.

Other copies: Turso's dashboard shows your plan's restore options. With a local database, stop the server and copy the whole `DATA_DIR` folder.

## Security

- **Lost a phone?** Use **Settings → Security → Sign out on all devices**. This also stops notifications on every phone. Changing `ADMIN_PASSWORD` signs everyone out too.
- **Someone stopped helping?** Remove them in **Settings → Staff logins**. They are signed out and stop getting notifications; everyone else stays signed in.
- **Use https.** The admin sign-in doesn't work over plain http in production. Render provides https for you.
- **Keep secrets out of Git.** `.env` and `data/` are already ignored.
- **Set `TRUST_PROXY` correctly.** The limits on sign-in attempts and orders rely on it to tell visitors apart.

The server also blocks writes to the API from other websites, checks that uploads are real images, and sends a strict Content-Security-Policy.

## Project layout

```
server/         Express API
  app.js        Routes
  db.js         Database tables and migrations
  settings.js   Checks and reads what admin saves
  seed.js       Starting menu and default settings
  auth.js       Admin sign-in and rate limits
  security.js   Security headers and request checks
  mailer.js     Alert emails
  push.js       Phone notifications
  jobs.js       Scheduled tasks
  backup.js     Saving and restoring backups
  restore.js    The `npm run restore` command
  share.js      Link previews and faster loading
  rules.js      Small rules used in several places
src/brand.js    Colour themes and fonts          (shared by the shop, admin and server)
src/content.js  Words, photos and parts of the shop page        (shared)
src/ordering.js Open days and delivery prices                   (shared)
src/site/       The shop
src/admin/      The admin dashboard
src/styles/     Styles for both
public/         Images, app icons and the notification script
tests/          Automated tests
render.yaml     Render setup
```

## License

All rights reserved. This project is not open source: you may not use, copy, change or share it without written permission, and it does not accept contributions. See [LICENSE](LICENSE).
