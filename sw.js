/* opens the scrambled files, but only on a phone or laptop that was given the code */
'use strict';
const HOME = new URL('./', self.location).pathname, SALT = 'vels preview', OPEN = ['sw.js', 'gate.js', 'gate.css', 'gate.woff2'];
const TYPE = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', woff2: 'font/woff2', mp4: 'video/mp4', txt: 'text/plain' };
let keys = null, lately = new Map();
const db = (mode, f) => new Promise((ok, no) => { const o = indexedDB.open('preview', 1); o.onupgradeneeded = () => o.result.createObjectStore('k'); o.onerror = () => no(o.error); o.onsuccess = () => { const t = o.result.transaction('k', mode), r = f(t.objectStore('k')); t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = () => no(t.error); }; });
const make = async code => {
  const b = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']), bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(SALT), iterations: 200000 }, b, 512);
  return { a: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['decrypt']), n: await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) };
};
const read = async (k, path) => {
  if (lately.has(path)) return lately.get(path);
  const s = new Uint8Array(await crypto.subtle.sign('HMAC', k.n, new TextEncoder().encode(path))), name = [...s.slice(0, 16)].map(x => x.toString(16).padStart(2, '0')).join('');
  const r = await fetch(HOME + 'x/' + name); if (r.status === 404) return null; if (!r.ok) throw new Error('net');
  const b = await r.arrayBuffer(), d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: new TextEncoder().encode(path) }, k.a, b.slice(12));
  if (/\.mp4$/.test(path)) { lately.set(path, d); if (lately.size > 2) lately.delete(lately.keys().next().value); } return d; /* a phone asks for a film in many small pieces */
};
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => e.waitUntil((async () => { let ok = false; try { const k = await make(String(e.data.code)); ok = !!await read(k, 'index.html'); if (ok) { keys = k; await db('readwrite', s => s.put(k, 'k')); } } catch (x) { ok = false; } e.ports[0].postMessage(ok); })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin || !u.pathname.startsWith(HOME) || e.request.method !== 'GET') return;
  let p = decodeURIComponent(u.pathname.slice(HOME.length)); if (OPEN.includes(p) || p.startsWith('x/')) return;
  e.respondWith((async () => {
    keys = keys || await db('readonly', s => s.get('k')).catch(() => null); if (!keys) return e.request.mode === 'navigate' && p && p !== 'index.html' ? Response.redirect(HOME) : fetch(e.request);
    if (!p || p.endsWith('/')) p += 'index.html';
    let d; try { d = await read(keys, p); if (!d && e.request.mode === 'navigate') { if (await read(keys, 'index.html').catch(() => null)) { d = await read(keys, '404.html'); p = '404.html'; } } } catch (x) { if (x.message === 'net' || x.name === 'TypeError') return Response.error(); d = null; }
    if (!d) { if (e.request.mode !== 'navigate') return new Response('', { status: 404 }); keys = null; lately.clear(); await db('readwrite', s => s.delete('k')).catch(() => {}); return Response.redirect(HOME); } /* the preview was closed */
    const h = { 'Content-Type': TYPE[p.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' }, g = /^bytes=(\d*)-(\d*)$/.exec(e.request.headers.get('range') || '');
    if (g && (g[1] || g[2])) { const n = d.byteLength, a = g[1] ? +g[1] : Math.max(0, n - +g[2]), z = g[1] && g[2] ? Math.min(+g[2], n - 1) : n - 1; if (a > z) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + n } }); return new Response(d.slice(a, z + 1), { status: 206, headers: { ...h, 'Content-Range': `bytes ${a}-${z}/${n}`, 'Content-Length': String(z - a + 1) } }); }
    return new Response(d, { headers: h });
  })());
});
