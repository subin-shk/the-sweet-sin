import { useId, useState } from 'react';

/** A text box that suggests names while you type. Anything can be typed; the suggestions are only a shortcut. */
export default function NameBox({ value, onChange, options, label, ...rest }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1); // the suggestion chosen with the arrow keys
  const typed = value.trim().toLowerCase();
  const exact = options.some((o) => o.name.toLowerCase() === typed);
  const found = options.filter((o) => o.name.toLowerCase().includes(typed));
  if (typed && !exact) found.push({ name: value.trim(), note: 'New product' });
  const done = found.length === 1 && exact;
  const shown = open && found.length > 0 && !done;

  const pick = (name) => { onChange(name); setOpen(false); setActive(-1); };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!shown) { setOpen(true); setActive(-1); return; }
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a < 0 && step < 0 ? found.length - 1 : (a + step + found.length) % found.length));
    } else if (shown && e.key === 'Enter') { e.preventDefault(); if (found[active]) pick(found[active].name); else setOpen(false); }
    else if (shown && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); } // closes the list, not the whole form
  };

  return (
    <div className="adm-namebox">
      <input {...rest} role="combobox" aria-label={label} aria-expanded={shown} aria-controls={id} aria-autocomplete="list" autoComplete="off"
        aria-activedescendant={shown && active >= 0 ? `${id}-${active}` : undefined} value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1); }} onKeyDown={onKeyDown} />
      {shown && (
        <ul id={id} role="listbox" aria-label="Suggestions" onMouseDown={(e) => e.preventDefault()}>
          {found.map((o, i) => (
            <li key={i} id={`${id}-${i}`} role="option" aria-selected={i === active} ref={i === active ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
              onClick={() => pick(o.name)}>{o.name}{o.note && <small>{o.note}</small>}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
