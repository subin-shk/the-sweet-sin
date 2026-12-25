import { GetApp } from './GetApp.jsx';
import StaffLogin from './StaffLogin.jsx';
import NotifyCard from './NotifyCard.jsx';
import { useEffect, useMemo, useState } from 'react';
import Wordmark from '../Wordmark.jsx';
import { CUSTOM_THEME, FONT_STYLES, THEMES, applyTheme, bodyFont, fontStyle, headingFont, loadFonts, themeVars } from '../brand.js';

const SAVED_KEYS = ['shop_name', 'shop_tagline', 'shop_font', 'shop_theme', 'shop_color', 'ordering_open', 'closed_message', 'delivery_note', 'currency',
  'min_notice_days', 'notify_email', 'instagram', 'whatsapp', 'email'];

export default function Settings({ call, onBrand }) {
  const [f, setF] = useState(null);
  const [saved, setSaved] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState(null); // { ok, text }
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    FONT_STYLES.forEach(loadFonts); // so every choice previews in its own fonts
    call('/api/admin/settings').then((s) => { setF(s); setSaved(s); }).catch((e) => setMsg(e.message));
  }, []);

  const changed = useMemo(() => f && saved && SAVED_KEYS.some((k) => String(f[k]) !== String(saved[k])), [f, saved]);
  if (!f) return <p className="adm-empty">{msg || 'Loading…'}</p>;

  const set = (k) => (e) => { setMsg(''); setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })); };

  async function save(e) {
    e?.preventDefault(); setBusy(true); setMsg('');
    try {
      const s = await call('/api/admin/settings', { method: 'PUT', body: f });
      setF(s); setSaved(s); onBrand?.({ name: s.shop_name, tagline: s.shop_tagline }); applyTheme(s.shop_theme, s.shop_color);
      setMsg('Saved. Your shop shows the changes now.');
    }
    catch (x) { setMsg(x.message); }
    finally { setBusy(false); }
  }

  async function sendTest() {
    setTesting(true); setTest(null);
    try {
      const r = await call('/api/admin/settings/test-email', { method: 'POST' });
      setTest({ ok: true, text: `Test email sent to ${r.to.join(', ')}. Check the inbox. If it's not there, look in Spam and mark it "Not spam".` });
    } catch (x) {
      setTest({ ok: false, text: x.status === 422 ? x.message : "The test email couldn't be sent. Ask the person who set up your website to check the email settings." });
    } finally { setTesting(false); }
  }

  async function signOutEverywhere() {
    if (!confirm('Sign out of admin on every phone and computer, including this one and your staff\u2019s?')) return;
    try { await call('/api/admin/logout-all', { method: 'POST' }); location.reload(); }
    catch (x) { setMsg(x.message); }
  }

  const font = fontStyle(f.shop_font);

  return (
    <section>
      <div className="adm-head"><h1>Settings</h1></div>
      <form className="adm-settings" onSubmit={save} noValidate>

        <div className="adm-settings-cols">
        <div>
        <fieldset>
          <legend>Your shop</legend>
          <div className="adm-brand-preview" style={{ ...themeVars(f.shop_theme, f.shop_color), '--serif': headingFont(font), '--sans': bodyFont(font) }}>
            <span className="adm-preview-label">Preview</span>
            <Wordmark name={f.shop_name || ' '} tagline={f.shop_tagline} />
            <p className="adm-preview-h">Baked soft. Loved <em>deeply.</em></p>
            <p className="adm-preview-p">Thick, tender cookies with golden edges and soft centres.</p>
            <span className="adm-preview-btn" aria-hidden="true">Order now</span>
          </div>
          <label className="field"><span>Shop name</span>
            <input value={f.shop_name} onChange={set('shop_name')} maxLength={30} required /></label>
          <label className="field"><span>Small line under the name <span className="optional">optional</span></span>
            <input value={f.shop_tagline} onChange={set('shop_tagline')} maxLength={30} placeholder="e.g. Patisserie" /></label>
          <div className="field">
            <span id="theme-label">Colours</span>
            <div className="adm-fonts" role="radiogroup" aria-labelledby="theme-label">
              {[...THEMES, { id: CUSTOM_THEME, label: 'Your own colour' }].map((t) => (
                <label key={t.id} className={`adm-font ${f.shop_theme === t.id ? 'on' : ''}`}>
                  <input type="radio" name="shop_theme" value={t.id} checked={f.shop_theme === t.id} onChange={set('shop_theme')} />
                  <span className="adm-swatches" style={themeVars(t.id, f.shop_color)} aria-hidden="true"><i /><i /><i /><i /></span>
                  <span className="adm-font-p">{t.label}</span>
                </label>
              ))}
            </div>
            {f.shop_theme === CUSTOM_THEME && (
              <label className="adm-color">
                <input type="color" value={f.shop_color} onChange={set('shop_color')} />
                <span><b>Tap to choose your main colour</b>
                  <small>The rest is matched to it. Light colours are darkened so your text stays easy to read.</small></span>
              </label>
            )}
            <span className="field-hint">Changes the colours of the shop and this admin page when you save.</span>
          </div>
          <div className="field">
            <span id="font-label">Fonts</span>
            <div className="adm-fonts" role="radiogroup" aria-labelledby="font-label">
              {FONT_STYLES.map((s) => (
                <label key={s.id} className={`adm-font ${f.shop_font === s.id ? 'on' : ''}`}>
                  <input type="radio" name="shop_font" value={s.id} checked={f.shop_font === s.id} onChange={set('shop_font')} />
                  <span className="adm-font-h" style={{ fontFamily: headingFont(s) }}>Sweet treats</span>
                  <span className="adm-font-p" style={{ fontFamily: bodyFont(s) }}>{s.label}</span>
                </label>
              ))}
            </div>
            <span className="field-hint">Changes the lettering on the whole shop.</span>
          </div>
        </fieldset>

        <fieldset>
          <legend>Contact details</legend>
          <p className="field-hint adm-fieldset-note">Shown in the Contact part of your shop. Leave any of them empty to hide it.</p>
          <label className="field"><span>Instagram name</span>
            <span className="adm-prefix"><i>@</i><input value={f.instagram} onChange={set('instagram')} placeholder="thesweetsin" maxLength={60} /></span></label>
          <label className="field"><span>WhatsApp number</span>
            <input value={f.whatsapp} onChange={set('whatsapp')} placeholder="9779800000000" inputMode="tel" maxLength={20} />
            <span className="field-hint">Start with 977, then the number. No spaces.</span></label>
          <label className="field"><span>Email</span>
            <input type="email" value={f.email} onChange={set('email')} placeholder="hello@thesweetsin.com" maxLength={120} /></label>
        </fieldset>
        </div>
        <div>
        <fieldset>
          <legend>Taking orders</legend>
          <label className="adm-switch-row">
            <input type="checkbox" className="adm-toggle" checked={f.ordering_open} onChange={set('ordering_open')} />
            <span><b>{f.ordering_open ? 'Open for orders' : 'Orders are paused'}</b>
              <small>{f.ordering_open ? 'Customers can place orders.' : 'Customers can see the menu but can\u2019t order.'}</small></span>
          </label>
          {!f.ordering_open && (
            <label className="field"><span>Message customers see while paused</span>
              <input value={f.closed_message} onChange={set('closed_message')} maxLength={300} /></label>
          )}
          <label className="field adm-narrow"><span>Order how many days ahead?</span>
            <span className="adm-suffix"><input type="number" min={0} max={30} value={f.min_notice_days} onChange={set('min_notice_days')} /><i>days</i></span>
            <span className="field-hint">The earliest date customers can pick. 2 = order today, ready the day after tomorrow.</span></label>
          <label className="field"><span>Delivery note</span>
            <input value={f.delivery_note} onChange={set('delivery_note')} maxLength={300} />
            <span className="field-hint">Shown to customers who choose delivery.</span></label>
          <label className="field adm-narrow"><span>Currency</span>
            <input value={f.currency} onChange={set('currency')} maxLength={8} placeholder="NPR" />
            <span className="field-hint">Shown before every price.</span></label>
        </fieldset>

        <fieldset>
          <legend>Order alerts</legend>
          <GetApp />
          <NotifyCard call={call} />
          {!f.email_configured ? (
            <p className="adm-callout">Order emails aren't switched on yet. Ask the person who set up your website to turn them on.
              Until then, new orders still show up in the Orders tab.</p>
          ) : null}
          <label className="field"><span>Also email new orders to</span>
            <input value={f.notify_email} onChange={set('notify_email')} placeholder="you@gmail.com" maxLength={300} inputMode="email" />
            <span className="field-hint">You'll get an email the moment someone orders. To send to two people, put a comma between the addresses.</span></label>
          {f.email_configured && (
            <div className="adm-test">
              <button type="button" className="btn btn-ghost adm-sm" onClick={sendTest}
                disabled={testing || !saved.notify_email || saved.notify_email !== f.notify_email}>
                {testing ? 'Sending…' : 'Send me a test email'}
              </button>
              {saved.notify_email !== f.notify_email
                ? <p className="adm-msg">Save first, then send a test.</p>
                : test && <p className={`adm-msg ${test.ok ? 'adm-ok' : 'adm-bad'}`} role="status">{test.text}</p>}
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend>Staff login</legend>
          <StaffLogin call={call} />
        </fieldset>

        <fieldset>
          <legend>Security</legend>
          <p className="field-hint adm-fieldset-note">Lost your phone, or signed in on someone else's computer? This signs you and your staff out everywhere. You can sign straight back in here.</p>
          <button type="button" className="btn btn-ghost adm-sm adm-danger-btn" onClick={signOutEverywhere}>Sign out on all devices</button>
        </fieldset>

        </div>
        </div>

        <div className={`adm-save ${changed ? 'dirty' : ''}`}>
          <p className="adm-msg" role="status">{changed ? 'You have unsaved changes.' : msg}</p>
          <button className="btn btn-primary adm-sm" type="submit" disabled={busy || !changed}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
    </section>
  );
}
