import { useState } from 'react';
import { WEEKDAYS } from '../ordering.js';
import { GetApp } from './GetApp.jsx';
import NotifyCard from './NotifyCard.jsx';
import { Choices, Field, Toggle } from './ui.jsx';

export function TakingOrders({ f, set, put }) {
  const flipDay = (d) => put('closed_days', f.closed_days.includes(d) ? f.closed_days.filter((x) => x !== d) : [...f.closed_days, d].sort());
  const holiday = (i, changes) => put('closed_dates', f.closed_dates.map((h, j) => (j === i ? { ...h, ...changes } : h)));
  return (
    <>
      <Toggle on={f.ordering_open} onChange={(on) => put('ordering_open', on)} title={f.ordering_open ? 'Open for orders' : 'Orders are paused'}
        about={f.ordering_open ? 'Customers can place orders.' : 'Customers can see the menu but can’t order.'} />
      {!f.ordering_open && (
        <Field label="Message customers see while paused"><input value={f.closed_message} onChange={set('closed_message')} maxLength={300} /></Field>
      )}

      <h3 className="adm-h3">Which days are you open?</h3>
      <p className="field-hint adm-fieldset-note">Tap a day to open or close it. Customers can't choose a closed day for pickup or delivery.</p>
      <div className="adm-days">
        {WEEKDAYS.map((name, d) => {
          const open = !f.closed_days.includes(d);
          return (
            <button key={d} type="button" className={open ? 'on' : ''} aria-pressed={open} aria-label={`${name}: ${open ? 'open' : 'closed'}`} onClick={() => flipDay(d)}>
              <b>{name.slice(0, 3)}</b><small>{open ? 'Open' : 'Closed'}</small></button>
          );
        })}
      </div>

      <h3 className="adm-h3">Holidays and days off</h3>
      {!f.closed_dates.length && <p className="field-hint adm-fieldset-note">None planned. Add one for Dashain, a trip, or a day off.</p>}
      {f.closed_dates.map((h, i) => (
        <div className="adm-holiday" key={i}>
          <Field label="First day off"><input type="date" value={h.from} onChange={(e) => holiday(i, { from: e.target.value, to: !h.to || h.to < e.target.value ? e.target.value : h.to })} /></Field>
          <Field label="Last day off"><input type="date" value={h.to} min={h.from} onChange={(e) => holiday(i, { to: e.target.value })} /></Field>
          <Field label="Reason" optional><input value={h.note} maxLength={40} placeholder="e.g. Dashain" onChange={(e) => holiday(i, { note: e.target.value })} /></Field>
          <button type="button" className="adm-link adm-danger" onClick={() => put('closed_dates', f.closed_dates.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      <button type="button" className="btn btn-ghost adm-sm adm-add" onClick={() => put('closed_dates', [...f.closed_dates, { from: '', to: '', note: '' }])}>+ Add a holiday</button>

      <h3 className="adm-h3">Limits</h3>
      <Field narrow label="Order how many days ahead?" hint="2 = order today, ready the day after tomorrow.">
        <span className="adm-suffix"><input type="number" min={0} max={30} value={f.min_notice_days} onChange={set('min_notice_days')} /><i>days</i></span></Field>
      <Field narrow label="Most orders in one day" optional hint="When a day is full, customers are asked to choose another. Leave empty for no limit.">
        <span className="adm-suffix"><input type="number" min={1} max={999} value={f.daily_limit} onChange={set('daily_limit')} placeholder="No limit" /><i>orders</i></span></Field>
    </>
  );
}

const PHONE_NOTE = ' We confirm the delivery charge when we call.';
export function Delivery({ f, set, put }) {
  const cur = f.currency || 'NPR';
  // The usual note says the charge is agreed by phone, so keep it true when that changes.
  const setMode = (mode) => {
    put('delivery_mode', mode);
    const bare = f.delivery_note.replace(PHONE_NOTE, '');
    if (mode !== 'ask' && bare !== f.delivery_note) put('delivery_note', bare);
    if (mode === 'ask' && f.delivery_note === 'Delivery inside the valley.') put('delivery_note', bare + PHONE_NOTE);
    if (mode === 'areas' && !f.delivery_areas.length) put('delivery_areas', [{ name: '', fee: '' }]);
  };
  const area = (i, changes) => put('delivery_areas', f.delivery_areas.map((a, j) => (j === i ? { ...a, ...changes } : a)));
  return (
    <>
      <h3 className="adm-h3">What does delivery cost?</h3>
      <Choices name="delivery_mode" label="Delivery cost" value={f.delivery_mode} onChange={setMode} options={[
        { value: 'ask', title: 'We agree it on the phone', about: 'No price is shown. You tell the customer when you call.' },
        { value: 'fixed', title: 'One price everywhere', about: 'The same amount is added to every delivery.' },
        { value: 'areas', title: 'A price for each area', about: 'Customers choose their area and see the price.' },
        { value: 'free', title: 'Free delivery' },
        { value: 'off', title: 'No delivery, pickup only' },
      ]} />
      {f.delivery_mode === 'fixed' && (
        <Field narrow label={`Delivery price (${cur})`}><input type="number" min="0" step="any" inputMode="decimal" value={f.delivery_fee} onChange={set('delivery_fee')} /></Field>
      )}
      {f.delivery_mode === 'areas' && (
        <div className="adm-areas">
          {f.delivery_areas.map((a, i) => (
            <div className="adm-size-row" key={i}>
              <input aria-label={`Area ${i + 1} name`} value={a.name} maxLength={40} placeholder="e.g. Thamel" onChange={(e) => area(i, { name: e.target.value })} />
              <input aria-label={`Area ${i + 1} price`} type="number" min="0" step="any" inputMode="decimal" value={a.fee} placeholder={`Price (${cur})`} onChange={(e) => area(i, { fee: e.target.value })} />
              <button type="button" className="adm-icon" aria-label={`Remove ${a.name || `area ${i + 1}`}`} onClick={() => put('delivery_areas', f.delivery_areas.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <button type="button" className="btn btn-ghost adm-sm adm-add" onClick={() => put('delivery_areas', [...f.delivery_areas, { name: '', fee: '' }])}>+ Add an area</button>
        </div>
      )}
      {f.delivery_mode !== 'off' && (
        <Field label="Delivery note" optional hint="Shown to customers who choose delivery."><input value={f.delivery_note} onChange={set('delivery_note')} maxLength={300} /></Field>
      )}
      <h3 className="adm-h3">Prices</h3>
      <Field narrow label="Currency" hint="Shown before every price."><input value={f.currency} onChange={set('currency')} maxLength={8} placeholder="NPR" /></Field>
    </>
  );
}

export function Alerts({ f, saved, set, put, call }) {
  const [test, setTest] = useState(null); // { ok, text }
  const [testing, setTesting] = useState(false);
  async function sendTest() {
    setTesting(true); setTest(null);
    try {
      const r = await call('/api/admin/settings/test-email', { method: 'POST' });
      setTest({ ok: true, text: `Test email sent to ${r.to.join(', ')}. Check the inbox. If it's not there, look in Spam and mark it "Not spam".` });
    } catch (x) {
      setTest({ ok: false, text: x.status === 422 ? x.message : "The test email couldn't be sent. Ask the person who set up your website to check the email settings." });
    } finally { setTesting(false); }
  }
  return (
    <>
      <GetApp />
      <NotifyCard call={call} />
      {!f.email_configured && (
        <p className="adm-callout">Order emails aren't switched on yet. Ask the person who set up your website to turn them on.
          Until then, new orders still show up in the Orders tab.</p>
      )}
      <Field label="Also email new orders to" hint="You'll get an email the moment someone orders. To send to two people, put a comma between the addresses.">
        <input value={f.notify_email} onChange={set('notify_email')} placeholder="you@gmail.com" maxLength={300} inputMode="email" /></Field>
      {f.email_configured && (
        <div className="adm-test">
          <button type="button" className="btn btn-ghost adm-sm" onClick={sendTest} disabled={testing || !saved.notify_email || saved.notify_email !== f.notify_email}>
            {testing ? 'Sending…' : 'Send me a test email'}</button>
          {saved.notify_email !== f.notify_email ? <p className="adm-msg">Save first, then send a test.</p>
            : test && <p className={`adm-msg ${test.ok ? 'adm-ok' : 'adm-bad'}`} role="status">{test.text}</p>}
        </div>
      )}
      <Toggle on={f.morning_summary} onChange={(on) => put('morning_summary', on)} title="Morning summary"
        about="At 7 in the morning, see how much to make today and tomorrow, and how many orders still need a call. Comes as a phone notification, and by email if you added one above. Quiet days send nothing." />
    </>
  );
}
