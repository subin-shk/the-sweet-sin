import { useState } from 'react';

const at = (ts) => new Date(ts.replace(' ', 'T') + 'Z').toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const line = (e) => `${e.what} by ${e.who} · ${at(e.at)}`;

/** "Confirmed by Asha · 25 Dec, 12:56", which opens to show every change. */
export default function History({ o, call }) {
  const [all, setAll] = useState(null);
  if (!o.last_who) return null;
  const load = () => call(`/api/admin/orders/${o.id}/history`).then(setAll).catch(() => setAll([]));
  return (
    <details className="adm-history" onToggle={(e) => e.currentTarget.open && !all && load()}>
      <summary>{line({ who: o.last_who, what: o.last_what, at: o.last_at })}</summary>
      <ul>{all ? all.map((e, i) => <li key={i}>{line(e)}</li>) : <li>Loading…</li>}</ul>
    </details>
  );
}
