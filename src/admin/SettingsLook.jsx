import Wordmark from '../Wordmark.jsx';
import Rich from '../site/Rich.jsx';
import { CUSTOM_THEME, FONT_STYLES, THEMES, bodyFont, fontStyle, headingFont, themeVars } from '../brand.js';
import { DEFAULT_TEXT, PARTS, PHOTOS, SHARE_FIELDS, WORDS, photoProps, shareInfo } from '../content.js';
import { Field, PhotoPicker, Toggle } from './ui.jsx';

/** Settings pages for how the shop looks. Each gets: f (the draft), set(key)(event), put(key, value), putContent(part, changes). */

function Preview({ f }) {
  const font = fontStyle(f.shop_font);
  const t = f.content.text;
  return (
    <div className="adm-brand-preview" style={{ ...themeVars(f.shop_theme, f.shop_color), '--serif': headingFont(font), '--sans': bodyFont(font) }}>
      <span className="adm-preview-label">Preview</span>
      <Wordmark name={f.shop_name || ' '} tagline={f.shop_tagline} logo={f.content.logo} />
      <p className="adm-preview-h"><Rich text={`${t.hero_line1} ${t.hero_line2}`} /></p>
      <p className="adm-preview-p">{t.hero_text}</p>
      <span className="adm-preview-btn" aria-hidden="true">Order now</span>
    </div>
  );
}

export function NameLogo({ f, set, putContent, call, onBusy }) {
  return (
    <>
      <Preview f={f} />
      <Field label="Shop name"><input value={f.shop_name} onChange={set('shop_name')} maxLength={30} required /></Field>
      <Field label="Small line under the name" optional><input value={f.shop_tagline} onChange={set('shop_tagline')} maxLength={30} placeholder="e.g. Patisserie" /></Field>
      <h3 className="adm-h3">Logo <span className="optional">optional</span></h3>
      <p className="field-hint adm-fieldset-note">Shown instead of the written name. A PNG picture with a clear background looks best.</p>
      <PhotoPicker logo call={call} onBusy={onBusy} value={f.content.logo} shown={f.content.logo} label="Your logo" shape="Wide or square picture"
        resetLabel="Remove logo, show the name" onChange={(url) => putContent('logo', url)} />
    </>
  );
}

export function Colours({ f, set }) {
  return (
    <>
      <Preview f={f} />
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
        <span id="font-label">Lettering</span>
        <div className="adm-fonts" role="radiogroup" aria-labelledby="font-label">
          {FONT_STYLES.map((s) => (
            <label key={s.id} className={`adm-font ${f.shop_font === s.id ? 'on' : ''}`}>
              <input type="radio" name="shop_font" value={s.id} checked={f.shop_font === s.id} onChange={set('shop_font')} />
              <span className="adm-font-h" style={{ fontFamily: headingFont(s) }}>Sweet treats</span>
              <span className="adm-font-p" style={{ fontFamily: bodyFont(s) }}>{s.label}</span>
            </label>
          ))}
        </div>
      </div>
    </>
  );
}

/** Tip shown at the top of text-editing pages. */
function StarTip() {
  return (
    <p className="adm-tip">Put *stars* around a word to show it in your colour.
      <span>Loved *deeply* <i aria-hidden="true">→</i> Loved <em>deeply</em></span>
    </p>
  );
}

/** Renders fields + reset button for one WORDS group. */
function WordGroup({ g, text, write }) {
  const changed = g.fields.some((x) => text[x.key] !== DEFAULT_TEXT[x.key]);
  return (
    <>
      {g.fields.map((x) => (
        <Field key={x.key} label={x.label} optional={x.optional} hint={x.hint}>
          {x.rows
            ? <textarea rows={x.rows} value={text[x.key]} maxLength={x.max} onChange={(e) => write({ [x.key]: e.target.value })} />
            : <input value={text[x.key]} maxLength={x.max} onChange={(e) => write({ [x.key]: e.target.value })} />}
        </Field>
      ))}
      {changed && (
        <button type="button" className="adm-link adm-reset"
          onClick={() => write(Object.fromEntries(g.fields.map((x) => [x.key, x.value])))}>
          Put back the original words
        </button>
      )}
    </>
  );
}

/** Top of page — the headline and first impression. */
export function PageTopWords({ f, putContent }) {
  const { text } = f.content;
  const write = (changes) => putContent('text', { ...text, ...changes });
  const g = WORDS.find((g) => g.id === 'hero');
  return (
    <>
      <StarTip />
      <p className="field-hint adm-fieldset-note">{g.about}</p>
      <WordGroup g={g} text={text} write={write} />
    </>
  );
}

/** Your story — the about section customers read. */
export function StoryWords({ f, putContent }) {
  const { text } = f.content;
  const write = (changes) => putContent('text', { ...text, ...changes });
  const g = WORDS.find((g) => g.id === 'story');
  return (
    <>
      <StarTip />
      <p className="field-hint adm-fieldset-note">{g.about}</p>
      <WordGroup g={g} text={text} write={write} />
    </>
  );
}

/** Everything else — menu heading, ordering steps, close-up, contact text. */
export function MoreWords({ f, putContent }) {
  const { text, show } = f.content;
  const write = (changes) => putContent('text', { ...text, ...changes });
  const groups = WORDS.filter((g) => !['hero', 'story'].includes(g.id));
  return (
    <>
      <StarTip />
      {groups.map((g, i) => (
        <details key={g.id} className="adm-group-box" open={i === 0}>
          <summary>
            <b>{g.title}</b>
            <small>{show[g.id] === false ? 'Hidden from your shop right now' : g.about}</small>
          </summary>
          <div><WordGroup g={g} text={text} write={write} /></div>
        </details>
      ))}
    </>
  );
}

export function Photos({ f, putContent, call, onBusy }) {
  return (
    <>
      <p className="field-hint adm-fieldset-note">Any phone photo works. Photos of your menu items are changed in the <b>Menu items</b> tab.</p>
      <div className="adm-pics">
        {PHOTOS.map((x) => (
          <PhotoPicker key={x.key} call={call} onBusy={onBusy} label={x.label} shape={x.shape} value={f.content.photos[x.key]}
            shown={photoProps(f.content, x.key).src} onChange={(url) => putContent('photos', (old) => ({ ...old, [x.key]: url }))} />
        ))}
      </div>
    </>
  );
}

export function LinkPreview({ f, putContent, call, onBusy }) {
  const { text } = f.content;
  const s = shareInfo(f);
  return (
    <>
      <p className="field-hint adm-fieldset-note">What people see when your shop's link is sent on WhatsApp, Instagram or Facebook.</p>
      <div className="adm-link-card"><img src={s.image} alt="" /><div><b>{s.title}</b><p>{s.text}</p><small>{location.host}</small></div></div>
      <PhotoPicker share call={call} onBusy={onBusy} label="Preview photo" shape="Wide photo" value={f.content.photos.share} shown={s.image}
        resetLabel="Use your main photo" onChange={(url) => putContent('photos', (old) => ({ ...old, share: url }))} />
      {SHARE_FIELDS.map((x) => (
        <Field key={x.key} label={x.label}>
          {x.rows ? <textarea rows={x.rows} value={text[x.key]} maxLength={x.max} onChange={(e) => putContent('text', { ...text, [x.key]: e.target.value })} />
            : <input value={text[x.key]} maxLength={x.max} onChange={(e) => putContent('text', { ...text, [x.key]: e.target.value })} />}
        </Field>
      ))}
      <p className="field-hint">WhatsApp and Facebook remember old previews, so a change can take a few days to show for links already sent.</p>
    </>
  );
}

/** Page sections on/off + announcement — merged into one focused panel. */
export function Display({ f, putContent }) {
  const a = f.content.announcement;
  return (
    <>
      <h3 className="adm-h3">Page sections</h3>
      <p className="field-hint adm-fieldset-note">Turn off any part you don't need. Nothing is deleted, so you can turn it back on later.</p>
      {PARTS.map((x) => (
        <Toggle key={x.key} on={f.content.show[x.key]} title={x.label} about={x.about}
          onChange={(on) => putContent('show', { ...f.content.show, [x.key]: on })} />
      ))}
      <h3 className="adm-h3">Announcement</h3>
      <p className="field-hint adm-fieldset-note">A banner customers see at the very top of the page.</p>
      {a.on && a.text.trim() && (
        <p className="announce adm-announce-preview" style={themeVars(f.shop_theme, f.shop_color)}>{a.text}</p>
      )}
      <Toggle on={a.on} title={a.on ? 'Announcement is on' : 'No announcement showing'}
        about="A coloured line at the very top of your shop."
        onChange={(on) => putContent('announcement', { ...a, on })} />
      {a.on && (
        <Field label="Your announcement" hint={`${140 - a.text.length} characters left`}>
          <input value={a.text} maxLength={140} placeholder="e.g. Dashain orders open until 5 October"
            onChange={(e) => putContent('announcement', { ...a, text: e.target.value })} />
        </Field>
      )}
    </>
  );
}

/** Live preview of social links — tap to test before saving. */
function ContactPreview({ instagram, whatsapp, email }) {
  const rows = [
    instagram && { label: 'Instagram', href: `https://instagram.com/${instagram}`, text: `@${instagram}` },
    whatsapp && { label: 'WhatsApp', href: `https://wa.me/${whatsapp}`, text: `+${whatsapp}` },
    email && { label: 'Email', href: `mailto:${email}`, text: email },
  ].filter(Boolean);
  if (!rows.length) return null;
  return (
    <div className="adm-contact-preview">
      <span className="adm-contact-preview-heading">Preview — tap to test</span>
      {rows.map((r) => (
        <div key={r.label} className="adm-contact-preview-row">
          <span className="adm-contact-preview-label">{r.label}</span>
          <a href={r.href} target="_blank" rel="noopener noreferrer" className="adm-contact-preview-link">{r.text}</a>
        </div>
      ))}
    </div>
  );
}

export function ContactDetails({ f, set }) {
  return (
    <>
      <p className="field-hint adm-fieldset-note">How customers can reach you. Leave one empty and it shows "Coming soon" on your shop.</p>
      <Field label="Instagram username">
        <span className="adm-prefix"><i>@</i><input value={f.instagram} onChange={set('instagram')} placeholder="thesweetsin" maxLength={60} /></span>
      </Field>
      <Field label="WhatsApp number" hint="Country code first, then the number. No spaces — e.g. 9779800000000">
        <input value={f.whatsapp} onChange={set('whatsapp')} placeholder="9779800000000" inputMode="tel" maxLength={20} />
      </Field>
      <Field label="Email address">
        <input type="email" value={f.email} onChange={set('email')} placeholder="hello@thesweetsin.com" maxLength={120} />
      </Field>
      <ContactPreview instagram={f.instagram} whatsapp={f.whatsapp} email={f.email} />
    </>
  );
}
