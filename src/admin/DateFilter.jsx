/** Narrows the orders by the day they're for, or by the date and time they were placed. */
export const NO_DATES = { by: 'due', preset: '', from: '', to: '' };
const PRESETS = {
  due: [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['next7', 'Next 7 days'], ['last7', 'Last 7 days'], ['month', 'This month'], ['custom', 'Choose…']],
  placed: [['today', 'Today'], ['yesterday', 'Yesterday'], ['last7', 'Last 7 days'], ['month', 'This month'], ['custom', 'Choose…']],
};
const plus = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
const days = (preset, today) => {
  const [y, m] = today.split('-').map(Number);
  return {
    today: [today, today], tomorrow: [plus(today, 1), plus(today, 1)], yesterday: [plus(today, -1), plus(today, -1)],
    next7: [today, plus(today, 6)], last7: [plus(today, -6), today],
    month: [`${today.slice(0, 8)}01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)],
  }[preset];
};
// Orders are stored in UTC; the times here are the ones on this phone or computer, like the ones shown in the list.
const utc = (local) => { const d = new Date(local); return Number.isNaN(+d) ? '' : d.toISOString().slice(0, 19).replace('T', ' '); };

/** What to ask the server for, e.g. { by: 'due', from: '2026-12-29', to: '2026-12-29' }. */
export function dateQuery({ by, preset, from, to }, today) {
  if (!preset || !today) return {};
  if (preset === 'custom') {
    if (!from && !to) return {};
    return by === 'due' ? { by, from, to } : { by, from: from && utc(from), to: to && utc(`${to.slice(0, 16)}:59`) };
  }
  const [a, b] = days(preset, today);
  return by === 'due' ? { by, from: a, to: b } : { by, from: utc(`${a}T00:00:00`), to: utc(`${b}T23:59:59`) };
}

export default function DateFilter({ value: v, onChange }) {
  const type = v.by === 'due' ? 'date' : 'datetime-local';
  return (
    <div className="adm-dates" role="group" aria-label="Filter by date">
      <select aria-label="Which date" value={v.by} onChange={(e) => onChange({ ...NO_DATES, by: e.target.value, preset: PRESETS[e.target.value].some(([k]) => k === v.preset) ? v.preset : '' })}>
        <option value="due">For date</option><option value="placed">Time placed</option>
      </select>
      <select aria-label="When" value={v.preset} onChange={(e) => onChange({ ...v, preset: e.target.value })}>
        <option value="">Any time</option>
        {PRESETS[v.by].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      {v.preset === 'custom' && <>
        <label>From <input type={type} value={v.from} max={v.to || undefined} onChange={(e) => onChange({ ...v, from: e.target.value })} /></label>
        <label>To <input type={type} value={v.to} min={v.from || undefined} onChange={(e) => onChange({ ...v, to: e.target.value })} /></label>
      </>}
      {v.preset && <button type="button" className="adm-link" onClick={() => onChange({ ...NO_DATES, by: v.by })}>Clear</button>}
    </div>
  );
}
