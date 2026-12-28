// Runs in the page before the game (ShellPlugin.java): navigator.share and navigator.wakeLock, which WebView lacks.
(function () {
  if (window !== window.top) return;
  function call(method, args) {
    var plugins = window.Capacitor && window.Capacitor.Plugins;
    if (!plugins || !plugins.RollisleShell) return Promise.reject(new Error('no shell'));
    return plugins.RollisleShell[method](args);
  }
  function define(name, value) {
    Object.defineProperty(navigator, name, { value: value, configurable: true });
  }
  if (typeof navigator.share !== 'function') {
    define('share', function (data) {
      var text = [data && data.text, data && data.url].filter(Boolean).join(' ');
      return call('share', { text: text }).then(function () {});
    });
  }
  // Android keeps the flag while the app is in front, so one lock lasts until release() (match/useWakeLock.ts).
  var held = 0;
  define('wakeLock', {
    request: function () {
      return call('keepAwake', { on: true }).then(function () {
        held += 1;
        var lock = {
          type: 'screen',
          released: false,
          release: function () {
            if (lock.released) return Promise.resolve();
            lock.released = true;
            held -= 1;
            return held > 0
              ? Promise.resolve()
              : call('keepAwake', { on: false }).then(function () {});
          },
        };
        return lock;
      });
    },
  });
  // A reload or another page of the site starts without a lock.
  window.addEventListener('pagehide', function () {
    if (held > 0) call('keepAwake', { on: false });
  });
})();
