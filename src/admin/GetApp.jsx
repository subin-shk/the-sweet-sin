import { useEffect, useRef, useState } from 'react';
import { isAndroid, isIOS, isInstalled } from './push.js';

/**
 * Chrome's own "Install app" window, when it offers one (Android and computers; main.jsx keeps it
 * in window.__installPrompt). It can be used once. iPhones never offer it: Apple only
 * allows installing by hand from the Share menu.
 */
export function useInstallPrompt() {
  const [ready, setReady] = useState(() => !!window.__installPrompt);
  useEffect(() => {
    const sync = () => setReady(!!window.__installPrompt);
    addEventListener('installable', sync);
    return () => removeEventListener('installable', sync);
  }, []);
  /** Resolves true if they installed it. */
  const install = async () => {
    const e = window.__installPrompt; if (!e) return false;
    window.__installPrompt = null;
    e.prompt();
    const choice = await e.userChoice.catch(() => null);
    dispatchEvent(new Event('installable')); // every install button updates
    return choice?.outcome === 'accepted';
  };
  return { ready, install };
}

export const IosSteps = () => (
  <>
    <ol className="adm-steps">
      {!isIOS() && <li>On the iPhone, open <b>{location.host}/admin</b> in <b>Safari</b>.</li>}
      <li>In <b>Safari</b>, tap the <b>Share</b> button <ShareIcon />. If you don't see it, tap <b>•••</b> first.</li>
      <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
      <li>Open the new <b>Orders</b> app on your Home Screen and sign in.</li>
      <li>Tap <b>Turn on notifications</b> there, then <b>Allow</b>.</li>
    </ol>
    <p className="adm-muted">Needs iOS 16.4 or newer, and Safari (not Chrome).</p>
  </>
);

const AndroidSteps = () => (
  <ol className="adm-steps">
    {!isAndroid() && <li>On the Android phone, open <b>{location.host}/admin</b> in <b>Chrome</b>.</li>}
    <li>In <b>Chrome</b>, tap the <b>⋮</b> menu at the top right.</li>
    <li>Tap <b>Add to Home screen</b> (or <b>Install app</b>), then <b>Install</b>.</li>
    <li>Open the new <b>Orders</b> app and tap <b>Turn on notifications</b>, then <b>Allow</b>.</li>
  </ol>
);

/** The iPhone and Android download buttons, with the steps for the one chosen. */
export function GetApp() {
  const prompt = useInstallPrompt();
  const [show, setShow] = useState(null); // 'ios' | 'android' | 'done'
  if (isInstalled()) return null;

  const android = async () => {
    if (!isAndroid() || !prompt.ready) return setShow('android');
    if (await prompt.install()) setShow('done');
  };
  return (
    <div className="adm-getapp">
      <p>Get order notifications on your phone, like any other app.</p>
      <div className="adm-getapp-btns">
        <button type="button" className={`adm-store ${show === 'ios' ? 'on' : ''}`} aria-expanded={show === 'ios'} onClick={() => setShow('ios')}>
          <DownloadIcon /><span><small>Download for</small>iPhone</span></button>
        <button type="button" className={`adm-store ${show === 'android' ? 'on' : ''}`} aria-expanded={show === 'android'} onClick={android}>
          <DownloadIcon /><span><small>Download for</small>Android</span></button>
      </div>
      <div aria-live="polite">
        {show === 'ios' && <><p>Apple only lets you add it by hand. It takes 30 seconds:</p><IosSteps /></>}
        {show === 'android' && <AndroidSteps />}
        {show === 'done' && <p><b>Installing.</b> Open the new <b>Orders</b> app on your phone, then tap <b>Turn on notifications</b>.</p>}
      </div>
    </div>
  );
}

/** "Get the app": the same buttons in a pop-up. Hidden inside the app itself. */
export function GetAppLink({ className = '' }) {
  const box = useRef();
  if (isInstalled()) return null;
  return (
    <>
      <button type="button" className={`adm-getapp-link ${className}`} onClick={() => box.current.showModal()}><DownloadIcon />Get the app</button>
      <dialog ref={box} className="adm-dialog adm-getapp-dialog" aria-label="Get the Orders app"
        onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
        <div className="adm-dialog-head">
          <h2>Get the Orders app</h2>
          <button type="button" className="adm-icon" onClick={() => box.current.close()} aria-label="Close">✕</button>
        </div>
        <GetApp />
      </dialog>
    </>
  );
}

const DownloadIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const ShareIcon = () => (
  <svg className="adm-inline-icon" viewBox="0 0 24 24" aria-label="(square with an arrow pointing up)">
    <path d="M12 3v12M8 7l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M7 10H5.5A1.5 1.5 0 0 0 4 11.5v8A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18.5 10H17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);
