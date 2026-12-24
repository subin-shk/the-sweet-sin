import { useEffect, useState } from 'react';
import { isInstalled, usePush } from './push.js';

/** "Get a notification for every new order": set-up steps for this phone. */
export default function NotifyCard({ call, compact = false, onDismiss }) {
  const p = usePush(call);
  const [canInstall, setCanInstall] = useState(() => !!window.__installPrompt);
  useEffect(() => {
    const on = () => setCanInstall(true);
    addEventListener('installable', on);
    return () => removeEventListener('installable', on);
  }, []);
  const install = async () => {
    const e = window.__installPrompt; if (!e) return;
    e.prompt(); await e.userChoice.catch(() => {}); window.__installPrompt = null; setCanInstall(false);
  };

  if (p.status === 'checking' || (compact && p.status === 'on')) return null;

  return (
    <div className={`adm-notify ${compact ? 'compact' : ''} s-${p.status}`}>
      <div className="adm-notify-head">
        <BellIcon />
        <div>
          <h3>{p.status === 'on' ? 'Notifications are on' : 'Get a notification for every new order'}</h3>
          {p.status === 'on' && <p>This {p.ios ? 'iPhone' : 'device'} pings you the moment someone orders.
            {p.devices > 1 && ` ${p.devices} devices get them in total.`}</p>}
        </div>
        {compact && onDismiss && <button type="button" className="adm-icon adm-notify-x" onClick={onDismiss} aria-label="Hide this">✕</button>}
      </div>

      {p.status === 'needs-install' && (
        <>
          <p>On iPhone, notifications work once this page is an app on your Home Screen. It takes 30 seconds:</p>
          <ol className="adm-steps">
            <li>In <b>Safari</b>, tap the <b>Share</b> button <ShareIcon /> at the bottom of the screen.</li>
            <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
            <li>Open the new <b>Orders</b> app on your Home Screen and sign in.</li>
            <li>Tap <b>Turn on notifications</b> there, then <b>Allow</b>.</li>
          </ol>
          <p className="adm-muted">Needs iOS 16.4 or newer, and Safari (not Chrome).</p>
        </>
      )}

      {p.status === 'unsupported' && (
        <p>{p.ios && isInstalled()
          ? 'This iPhone needs an update for notifications: Settings → General → Software Update (iOS 16.4 or newer).'
          : 'This browser can\u2019t show notifications. On a phone, use Safari on iPhone or Chrome on Android.'}</p>
      )}

      {p.status === 'blocked' && (
        <p>Notifications are blocked for this app. {p.ios
          ? <>Open the iPhone <b>Settings</b> → <b>Notifications</b> → <b>Orders</b>, and turn on <b>Allow Notifications</b>.</>
          : <>Tap the icon next to the web address → <b>Permissions</b> (or Site settings) → <b>Notifications</b> → <b>Allow</b>.</>}
          {' '}Then come back here.</p>
      )}

      {p.status === 'off' && (
        <div className="adm-notify-actions">
          <button type="button" className="btn btn-primary adm-sm" onClick={p.turnOn} disabled={p.busy}>
            {p.busy ? 'Turning on…' : 'Turn on notifications'}
          </button>
          {canInstall && !isInstalled() && <button type="button" className="btn btn-ghost adm-sm" onClick={install}>Install as an app</button>}
        </div>
      )}

      {p.status === 'on' && !compact && (
        <div className="adm-notify-actions">
          <button type="button" className="btn btn-ghost adm-sm" onClick={p.test} disabled={p.busy}>Send me a test</button>
          <button type="button" className="adm-link" onClick={p.turnOff} disabled={p.busy}>Turn off on this device</button>
        </div>
      )}

      {p.msg && <p className="adm-msg" role="status">{p.msg}</p>}
    </div>
  );
}

const BellIcon = () => (
  <svg className="adm-notify-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M10 20.5a2 2 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);
const ShareIcon = () => (
  <svg className="adm-inline-icon" viewBox="0 0 24 24" aria-label="(square with an arrow pointing up)">
    <path d="M12 3v12M8 7l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M7 10H5.5A1.5 1.5 0 0 0 4 11.5v8A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18.5 10H17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);
