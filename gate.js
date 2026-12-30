/* The page that asks for the code. A link with the code in it, https://.../#the-code, opens by itself. */
(function () {
  'use strict';
  var says = document.getElementById('t');
  var form = document.querySelector('form');
  var codeInLink = function () {
    return decodeURIComponent(location.hash.slice(1)).trim();
  };
  var wanted = location.pathname; /* the site, or one page of it with a door of its own (add.js) */
  var code = codeInLink();
  history.replaceState(null, '', wanted); /* the code leaves the address bar at once */

  var ask = function (words) {
    says.textContent = words;
    form.hidden = false;
  };
  if (!('serviceWorker' in navigator) || !window.crypto || !crypto.subtle) {
    says.textContent = 'Open this link in Safari or Chrome, in a normal window.';
    return;
  }

  /* sw.js opens the files. It answers true when the code is right */
  var tell = function (worker, message) {
    return new Promise(function (resolve, reject) {
      var channel = new MessageChannel();
      channel.port1.onmessage = function (event) {
        resolve(event.data);
      };
      worker.postMessage(message, [channel.port2]);
      setTimeout(function () {
        reject(new Error('slow'));
      }, 20000);
    });
  };
  var open = function (typed) {
    says.textContent = 'Opening';
    form.hidden = true;
    return navigator.serviceWorker
      .register('sw.js', { updateViaCache: 'none' })
      .then(function () {
        return navigator.serviceWorker.ready;
      })
      .then(function (registration) {
        return tell(registration.active, { code: typed });
      })
      .then(function (right) {
        if (right === true) location.replace(wanted);
        else ask('That code does not open this preview.');
      })
      .catch(function () {
        ask('That did not work. Check your connection and try again.');
      });
  };

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    open(form.elements.c.value.trim());
  });
  addEventListener('hashchange', function () {
    var typed = codeInLink();
    if (!typed) return;
    history.replaceState(null, '', wanted);
    open(typed);
  });
  if (code) open(code);
  else ask('Type the code you were given.');
})();
