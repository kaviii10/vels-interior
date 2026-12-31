/* Opens the scrambled files, but only on a phone or laptop that was given the code. lock.js scrambled them. */
'use strict';
const HOME = new URL('./', self.location).pathname;
const OPEN_TO_ALL = ['sw.js', 'gate.js', 'gate.css', 'gate.woff2'];
const TYPES = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'text/javascript',
  json: 'application/json',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  png: 'image/png',
  woff2: 'font/woff2',
  mp4: 'video/mp4',
  txt: 'text/plain'
};
const bytesOf = words => new TextEncoder().encode(words);

/* ---------- the keys, kept on this device ---------- */
let keys = null;
const store = (mode, use) =>
  new Promise((resolve, reject) => {
    const opening = indexedDB.open('preview', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('k');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const transaction = opening.result.transaction('k', mode);
      const request = use(transaction.objectStore('k'));
      transaction.oncomplete = () => {
        opening.result.close();
        resolve(request.result);
      };
      transaction.onerror = () => reject(transaction.error);
    };
  });
/* The same two keys lock.js made from the code: a for what's in a file, n for its name. Those two names stay as they are: every
   phone that has opened the preview has them saved */
async function keysFrom(code) {
  const start = await crypto.subtle.importKey('raw', bytesOf(code), 'PBKDF2', false, ['deriveBits']);
  const how = { name: 'PBKDF2', hash: 'SHA-256', salt: bytesOf('vels preview'), iterations: 200000 };
  const bits = await crypto.subtle.deriveBits(how, start, 512);
  const forNames = { name: 'HMAC', hash: 'SHA-256' };
  return {
    a: await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['decrypt']),
    n: await crypto.subtle.importKey('raw', bits.slice(32), forNames, false, ['sign'])
  };
}
const forget = () => {
  keys = null;
  films.clear();
  return store('readwrite', box => box.delete('k')).catch(() => {});
};

/* ---------- opening a file ---------- */
const checked = new Map(); /* when each page, look and script was last asked for */
const films = new Map(); /* a phone asks for a film in many small pieces, so the last two stay open */
/* null when there's no such file. Throws when the code is wrong, or 'net' when the host is away */
async function read(using, name) {
  if (films.has(name)) return films.get(name);
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC', using.n, bytesOf(name)));
  const scrambled = [...signed.slice(0, 16)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  /* the host lets a browser keep its copy for ten minutes. Words and looks are asked for again once a minute, and each time somebody
     presses refresh, so a new one shows at once and going from page to page doesn't wait for the net. A picture that changes gets a
     new name, near enough, and those can stay */
  const now = Date.now();
  const old = /\.(html|css|js)$/.test(name) && !(now - checked.get(name) < 60000);
  const fresh = old ? 'no-cache' : 'default';
  const response = await fetch(`${HOME}x/${scrambled}`, { cache: fresh });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('net');
  if (old) checked.set(name, now);
  const bytes = await response.arrayBuffer();
  const how = { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: bytesOf(name) };
  const opened = await crypto.subtle.decrypt(how, using.a, bytes.slice(12));
  if (name.endsWith('.mp4')) {
    films.set(name, opened);
    if (films.size > 2) films.delete(films.keys().next().value);
  }
  return opened;
}
/* the piece of a film a phone asked for */
function pieceOf(bytes, range, headers) {
  const size = bytes.byteLength;
  const from = range[1] ? +range[1] : Math.max(0, size - +range[2]);
  const to = range[1] && range[2] ? Math.min(+range[2], size - 1) : size - 1;
  if (from > to) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  headers['Content-Range'] = `bytes ${from}-${to}/${size}`;
  headers['Content-Length'] = String(to - from + 1);
  return new Response(bytes.slice(from, to + 1), { status: 206, headers });
}
function answerWith(bytes, name, range) {
  const headers = {
    'Content-Type': TYPES[name.split('.').pop()] || 'application/octet-stream',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes'
  };
  const asked = /^bytes=(\d*)-(\d*)$/.exec(range || '');
  return asked && (asked[1] || asked[2]) ? pieceOf(bytes, asked, headers) : new Response(bytes, { headers });
}

async function answer(request, name) {
  const isPage = request.mode === 'navigate';
  if (isPage && request.cache !== 'default') checked.clear();
  keys = keys || (await store('readonly', box => box.get('k')).catch(() => null));
  if (!keys) return isPage && name && name !== 'index.html' ? Response.redirect(HOME) : fetch(request);
  if (!name || name.endsWith('/')) name += 'index.html';
  let bytes = null;
  try {
    bytes = await read(keys, name);
    if (!bytes && isPage && (await read(keys, 'index.html').catch(() => null))) {
      name = '404.html';
      bytes = await read(keys, name);
    }
  } catch (error) {
    if (error.message === 'net' || error.name === 'TypeError') return Response.error();
  }
  if (bytes) return answerWith(bytes, name, request.headers.get('range'));
  if (!isPage) return new Response('', { status: 404 });
  await forget(); /* the preview was closed */
  return Response.redirect(HOME);
}

/* ---------- what the page and the browser ask for ---------- */
async function tryCode(code) {
  try {
    const tried = await keysFrom(String(code));
    if (!(await read(tried, 'index.html'))) return false;
    keys = tried;
    await store('readwrite', box => box.put(tried, 'k'));
    return true;
  } catch {
    return false;
  }
}
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event =>
  event.waitUntil(tryCode(event.data.code).then(right => event.ports[0].postMessage(right)))
);
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(HOME) || request.method !== 'GET') return;
  const name = decodeURIComponent(url.pathname.slice(HOME.length));
  if (OPEN_TO_ALL.includes(name) || name.startsWith('x/')) return;
  event.respondWith(answer(request, name));
});
