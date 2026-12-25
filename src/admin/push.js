import { useCallback, useEffect, useState } from 'react';

/** Phone notifications in the admin app: what this device can do, and turning them on/off. */
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isAndroid = () => /Android/.test(navigator.userAgent);
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const keyBytes = (base64) => {
  const s = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};
const deviceName = () => {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || isIOS()) return 'iPad';
  if (/Android/.test(ua)) return 'Android phone';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows computer';
  return 'This device';
};

/**
 * status: 'checking' | 'needs-install' (iPhone, not yet on the Home Screen) | 'unsupported'
 *       | 'blocked' | 'off' | 'on'
 */
export function usePush(call) {
  const [status, setStatus] = useState('checking');
  const [devices, setDevices] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const refresh = useCallback(async () => {
    if (!supported()) { setStatus(isIOS() && !isInstalled() ? 'needs-install' : 'unsupported'); return; }
    if (Notification.permission === 'denied') { setStatus('blocked'); return; }
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      const r = await call(`/api/admin/push${sub ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : ''}`);
      setDevices(r.devices);
      setStatus(sub && r.thisDevice ? 'on' : 'off');
    } catch { setStatus('off'); }
  }, [call]);
  useEffect(() => { refresh(); }, [refresh]);

  const turnOn = async () => {
    setBusy(true); setMsg('');
    try {
      // Must be asked straight from the tap (iPhone requires it).
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setStatus(permission === 'denied' ? 'blocked' : 'off'); return; }
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await call('/api/admin/push');
      const sub = (await reg.pushManager.getSubscription())
        || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      const r = await call('/api/admin/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON(), device: deviceName() } });
      setDevices(r.devices); setStatus('on');
      setMsg('Done. Sending a test notification now…');
      await call('/api/admin/push/test', { method: 'POST', body: { endpoint: sub.endpoint } }).then(
        () => setMsg('Notifications are on. You should see a test one now.'),
        (e) => setMsg(e.message));
    } catch (e) { setMsg(e.message || "Couldn't turn on notifications. Try again."); }
    finally { setBusy(false); }
  };

  const turnOff = async () => {
    setBusy(true); setMsg('');
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        const r = await call('/api/admin/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } });
        await sub.unsubscribe();
        setDevices(r.devices);
      }
      setStatus('off'); setMsg('Notifications are off on this device.');
    } catch (e) { setMsg(e.message); }
    finally { setBusy(false); }
  };

  const test = async () => {
    setBusy(true); setMsg('');
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      await call('/api/admin/push/test', { method: 'POST', body: { endpoint: sub?.endpoint } });
      setMsg('Test sent. It should pop up in a few seconds.');
    } catch (e) { setMsg(e.message); }
    finally { setBusy(false); }
  };

  return { status, devices, busy, msg, turnOn, turnOff, test, ios: isIOS() };
}
