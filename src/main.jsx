import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import Site from './site/Site.jsx';

// The admin dashboard is a separate chunk so customers never download it.
const Admin = lazy(() => import('./admin/Admin.jsx'));
const isAdmin = location.pathname.replace(/\/+$/, '') === '/admin';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isAdmin ? <Suspense fallback={null}><Admin /></Suspense> : <Site />}
  </StrictMode>
);
