import { shopName } from './settings.js';

/**
 * Tasks that run by themselves while the server is up (started in index.js, live site only):
 *  - keepAwake: visits the shop's own address, because free hosting sleeps after 15 quiet minutes.
 *  - morning: at 7:00 in Nepal, a phone notification and email about the day's orders. Quiet days send nothing.
 */
const EVERY = 5 * 60_000;
const FROM_HOUR = 7, UNTIL_HOUR = 12; // if the server was down at 7:00, it still sends until noon
const BACKUP_DAYS = 30;

const clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' });
/** The date and hour in Nepal, whatever the server's own time zone. */
function nepal(now) {
  const p = Object.fromEntries(clock.formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
const plusDays = (date, n) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function createJobs({ db, push, mailer, getSettings, emailList, adminUrl = '', awakeUrl = '', fetchUrl = fetch }) {
  async function keepAwake() {
    if (!/^https:\/\//.test(awakeUrl)) return false;
    const res = await fetchUrl(`${awakeUrl.replace(/\/+$/, '')}/api/health`, { signal: AbortSignal.timeout(20_000) });
    return res.ok;
  }

  /** Returns what it sent, or null if it wasn't time, was already sent, or there was nothing to say. */
  async function morning(now = new Date()) {
    const { date, hour } = nepal(now);
    if (hour < FROM_HOUR || hour >= UNTIL_HOUR) return null;
    const s = await getSettings();
    if (s.morning_summary === '0' || s.last_morning === date) return null;

    const open = (await db.all("SELECT preferred_date, status, items FROM orders WHERE status IN ('new', 'confirmed')"))
      .map((o) => ({ ...o, pieces: JSON.parse(o.items).reduce((n, l) => n + l.qty, 0) }));
    const day = (d) => {
      const list = open.filter((o) => o.preferred_date === d);
      return list.length ? `${count(list.length, 'order')} (${count(list.reduce((n, o) => n + o.pieces, 0), 'item')})` : 'nothing to make';
    };
    const tomorrow = plusDays(date, 1);
    const toCall = open.filter((o) => o.status === 'new').length;
    const late = open.filter((o) => o.preferred_date < date).length;
    const due = open.some((o) => o.preferred_date === date || o.preferred_date === tomorrow);
    const lines = [];
    if (due) lines.push(`Tomorrow: ${day(tomorrow)}.`);
    if (toCall) lines.push(`${count(toCall, 'order')} still ${toCall === 1 ? 'needs' : 'need'} a call to confirm.`);
    if (late) lines.push(`${count(late, 'order')} from past days ${late === 1 ? "isn't" : "aren't"} finished.`);

    // Mondays, for the owner only: staff can't download backups.
    const isMonday = new Date(date).getUTCDay() === 1;
    const oldBackup = isMonday && (s.last_backup || '') < plusDays(date, -BACKUP_DAYS) && !!await db.get('SELECT 1 FROM orders LIMIT 1');
    const ownerLines = oldBackup ? [...lines, 'Time to save a backup: Settings, then Backup.'] : lines;
    if (!ownerLines.length) return null;

    // Marked as sent first, and only one server can do it, so nobody gets it twice (e.g. during a deploy).
    const mine = await db.run(`INSERT INTO settings (key, value) VALUES ('last_morning', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE settings.value < excluded.value`, [date]);
    if (!mine.rowsAffected) return null;

    const title = due ? `Today: ${day(date)}` : `Good morning from ${shopName(s)}`;
    const note = (body) => ({ title, body: body.join('\n'), url: '/admin#orders', tag: 'morning' });
    await push.notify(note(ownerLines), { role: 'owner' });
    if (lines.length) await push.notify(note(lines), { role: 'staff' });
    const to = emailList(s.notify_email);
    if (mailer.configured && to.length) {
      const html = `<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#3B2620;font-size:16px;line-height:1.6"><h2 style="font-family:Georgia,serif;font-weight:500">${esc(title)}</h2>
${ownerLines.map((l) => `<p style="margin:0 0 8px">${esc(l)}</p>`).join('\n')}${adminUrl ? `\n<p><a href="${esc(adminUrl)}">Open orders in admin</a></p>` : ''}
<p style="color:#76604F;font-size:13px">You can turn this off in Settings, under Order alerts.</p></div>`;
      await mailer.send({ to: to.join(', '), subject: title, text: [title, '', ...ownerLines, ...(adminUrl ? ['', adminUrl] : [])].join('\n'), html })
        .catch((e) => console.error('[jobs] Morning email:', e.message));
    }
    return { title, lines, ownerLines };
  }

  const tick = async () => {
    for (const [name, job] of [['keep awake', keepAwake], ['morning', () => morning()]]) {
      try { await job(); } catch (e) { console.error(`[jobs] ${name}: ${e.message}`); } // tried again next time
    }
  };
  return {
    keepAwake, morning,
    /** Runs shortly after starting, then every five minutes. */
    start() { setTimeout(tick, 20_000).unref(); setInterval(tick, EVERY).unref(); },
  };
}
