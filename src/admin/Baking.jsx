import { useEffect, useState } from 'react';
import { niceDay } from '../ordering.js';

/** What to bake for one day, added up across that day's orders. */
export default function Baking({ call }) {
  const [data, setData] = useState(null); // { today, days }
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState('');
  const load = () => call('/api/admin/baking').then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
  useEffect(() => {
    load();
    const seen = () => document.visibilityState === 'visible' && load();
    const t = setInterval(load, 60000);
    document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); };
  }, []);

  if (!data) return <p className="adm-empty">{error || 'Loading…'}</p>;
  if (!data.days.length) return <p className="adm-empty">Nothing to bake right now. New and confirmed orders show up here.</p>;
  const day = data.days.find((d) => d.date === picked) || data.days.find((d) => d.date >= data.today) || data.days[0];
  const name = (d) => (d === data.today ? 'Today' : niceDay(d));
  const pieces = day.items.reduce((n, i) => n + i.qty, 0);

  return (
    <div className="adm-baking">
      <div className="adm-filters" role="group" aria-label="Choose a day">
        {data.days.map((d) => (
          <button key={d.date} type="button" aria-pressed={d === day} className={d === day ? 'on' : ''} onClick={() => setPicked(d.date)}>
            {name(d.date)}{d.date < data.today && ' (late)'} <span>{d.orders.length}</span></button>
        ))}
      </div>
      {error && <p className="adm-error" role="alert">{error}</p>}
      <div className="adm-panel adm-bake">
        <div className="adm-bake-head">
          <div><h2>{niceDay(day.date)}</h2>
            <p className="adm-muted">{pieces} item{pieces === 1 ? '' : 's'} for {day.orders.length} order{day.orders.length === 1 ? '' : 's'}</p></div>
          <button type="button" className="btn btn-ghost adm-sm" onClick={() => print()}>Print</button>
        </div>
        {day.unconfirmed > 0 && <p className="adm-callout">{day.unconfirmed === 1 ? '1 order isn’t' : `${day.unconfirmed} orders aren’t`} confirmed yet. Call before you bake.</p>}
        <ul className="adm-bake-items">
          {day.items.map((i) => (
            <li key={`${i.name}|${i.size}`}><b>{i.qty}</b>
              <span>{i.name}{i.size && <strong className="adm-size"> {i.size}</strong>}
                {i.messages.map((m, n) => <span key={n} className="adm-cake-msg">{m.qty > 1 ? `${m.qty} with` : 'With'} message: “{m.text}”</span>)}</span></li>
          ))}
        </ul>
        <h3 className="adm-h3">Who it's for</h3>
        <ul className="adm-bake-orders">
          {day.orders.map((o) => (
            <li key={o.code}><b>{o.name}</b> <span className="adm-muted">{o.code} · {o.fulfilment === 'delivery' ? 'Delivery' : 'Pickup'}{o.status === 'new' && ' · Not confirmed'}</span>
              <span>{o.items.map((l) => `${l.qty} × ${l.name}${l.size ? ` (${l.size})` : ''}`).join(', ')}</span>
              {o.notes && <em>Note: {o.notes}</em>}</li>
          ))}
        </ul>
      </div>
      <p className="field-hint">Orders you mark as ready leave this list.</p>
    </div>
  );
}
