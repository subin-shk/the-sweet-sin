/** Small fetch wrapper: JSON in, JSON out, throws an Error carrying the server's message and field errors. */
export async function api(path, { method = 'GET', body, form } = {}) {
  const init = { method, credentials: 'same-origin', headers: {} };
  if (form) init.body = form;
  else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try { res = await fetch(path, init); }
  catch { throw Object.assign(new Error("We couldn't reach the bakery. Check your connection and try again."), { fields: {} }); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status, fields: data.fields || {}, data });
  return data;
}

export const formatPrice = (n, currency) =>
  (currency ? currency + ' ' : '') + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** Unsplash photos get a responsive srcset; uploaded photos are served as-is. */
export function imageProps(url, w, h) {
  if (!url) return {};
  if (url.startsWith('https://images.unsplash.com/')) {
    const base = url.split('&w=')[0];
    const at = (ww, hh, q = 75) => `${base}&w=${ww}${hh ? `&h=${hh}` : ''}&q=${q}`;
    const r = h ? h / w : null;
    return {
      src: at(w, h),
      srcSet: [480, 800].map((x) => `${at(x, r ? Math.round(x * r) : null)} ${x}w`).join(', '),
    };
  }
  if (url === '/images/tiramisu-box-800.jpg') {
    return { src: url, srcSet: '/images/tiramisu-box-480.jpg 480w, /images/tiramisu-box-800.jpg 800w' };
  }
  return { src: url };
}
