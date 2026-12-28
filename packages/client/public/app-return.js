/* global document, history, location, navigator, window, URLSearchParams */
// Where Google comes back when the sign-in began in an app shell (server accounts/social-app.ts; texts §4.221). It
// runs in the player's browser and opens the app with the one-use code, which only that app's session can use.
(function () {
  var p = new URLSearchParams(location.hash.replace(/^#/, ''));
  // The code never stays in the address or the history.
  history.replaceState(null, '', location.pathname);
  var text = {
    title: 'Повернись у застосунок Rollisle',
    text: 'Вхід завершиться там. Цю вкладку можна закрити',
    open: 'Відкрити Rollisle',
  };
  if (/^uk\b/i.test(navigator.language || '')) {
    document.documentElement.lang = 'uk';
    for (var id in text) document.getElementById(id).textContent = text[id];
  }
  var code = p.get('code') || '';
  var error = p.get('error') || '';
  var query = /^[A-Za-z0-9]{32}$/.test(code)
    ? 'code=' + code
    : error === 'cancelled' || error === 'failed'
      ? 'error=' + error
      : null;
  if (query === null) return;
  // Android: the package by name, so no other app can answer for ours.
  var link = /Android/i.test(navigator.userAgent)
    ? 'intent://signin?' +
      query +
      '#Intent;scheme=com.ralevio.rollisle;package=com.ralevio.rollisle;end'
    : 'com.ralevio.rollisle://signin?' + query;
  var button = document.getElementById('open');
  button.href = link;
  button.hidden = false;
  // After the page is drawn: a browser may want a tap for this, and then the button is there.
  window.addEventListener('load', function () {
    location.href = link;
  });
})();
