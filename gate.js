(function () {
  'use strict';
  var t = document.getElementById('t'), f = document.querySelector('form'), here = new URL('.', location.href).pathname, code = decodeURIComponent(location.hash.slice(1)).trim();
  history.replaceState(null, '', here); /* the code leaves the address bar at once */
  var ask = function (m) { t.textContent = m; f.hidden = false; };
  if (!('serviceWorker' in navigator) || !window.crypto || !crypto.subtle) { t.textContent = 'Open this link in Safari or Chrome, in a normal window.'; return; }
  var send = function (w, m) { return new Promise(function (ok, no) { var c = new MessageChannel(); c.port1.onmessage = function (e) { ok(e.data); }; w.postMessage(m, [c.port2]); setTimeout(function () { no(new Error('slow')); }, 20000); }); };
  var open = function (c) {
    t.textContent = 'Opening'; f.hidden = true;
    return navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function () { return navigator.serviceWorker.ready; }).then(function (r) { return send(r.active, { code: c }); }).then(function (ok) { if (ok === true) location.replace(here); else ask('That code does not open this preview.'); }).catch(function () { ask('That did not work. Check your connection and try again.'); });
  };
  f.addEventListener('submit', function (e) { e.preventDefault(); open(f.elements.c.value.trim()); });
  addEventListener('hashchange', function () { var c = decodeURIComponent(location.hash.slice(1)).trim(); if (!c) return; history.replaceState(null, '', here); open(c); });
  if (code) open(code); else ask('Type the code you were given.');
})();
