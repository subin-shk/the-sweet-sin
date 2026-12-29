import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import ErrorScreen from './ErrorScreen.jsx';
import Site from './site/Site.jsx';

// The admin dashboard is a separate chunk so customers never download it.
// A tab left open while a new version goes live asks for files that are gone: reload once to get the new ones.
addEventListener('vite:preloadError', (e) => {
  try {
    if (Date.now() - Number(sessionStorage.getItem('tss-reloaded') || 0) < 30000) return; // didn't help; ErrorScreen takes over
    sessionStorage.setItem('tss-reloaded', String(Date.now()));
  } catch { return; }
  e.preventDefault();
  location.reload();
});
const Admin = lazy(() => import('./admin/Admin.jsx'));
const isAdmin = location.pathname.replace(/\/+$/, '') === '/admin';

if (isAdmin) {
  // The admin is also a phone app: these make "Add to Home Screen" give it its own icon and window.
  const add = (tag, attrs) => document.head.append(Object.assign(document.createElement(tag), attrs));
  add('link', { rel: 'manifest', href: '/admin.webmanifest' });
  add('link', { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' });
  add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  add('meta', { name: 'apple-mobile-web-app-title', content: 'Orders' });
  add('meta', { name: 'theme-color', content: '#6B1F2E' });
  // Android offers its own "Install app" prompt; keep it for the Install button.
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__installPrompt = e; dispatchEvent(new Event('installable')); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/admin-sw.js', { scope: '/admin' }).catch(() => {});
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorScreen>{isAdmin ? <Suspense fallback={null}><Admin /></Suspense> : <Site />}</ErrorScreen>
  </StrictMode>
);
