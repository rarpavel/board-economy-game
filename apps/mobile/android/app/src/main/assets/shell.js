// Runs in the page before the game (ShellPlugin.java): navigator.share, canShare, wakeLock and the phone's theme, which
// WebView lacks.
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
    var textOf = function (data) {
      return [data && data.text, data && data.url].filter(Boolean).join(' ');
    };
    // Of files, one PNG: the picture of a result (packages/client/src/match/shareResult.ts).
    var canShare = function (data) {
      var files = data && data.files;
      if (!files) return textOf(data) !== '';
      return files.length === 1 && files[0].type === 'image/png' && files[0].size <= 8000000;
    };
    define('canShare', canShare);
    define('share', function (data) {
      if (!canShare(data)) return Promise.reject(new TypeError('cannot share this'));
      if (!data.files) return call('share', { text: textOf(data) }).then(function () {});
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () {
          resolve(reader.result.slice(reader.result.indexOf(',') + 1));
        };
        reader.onerror = function () {
          reject(reader.error);
        };
        reader.readAsDataURL(data.files[0]);
      })
        .then(function (png) {
          return call('share', { text: textOf(data), png: png });
        })
        .then(function () {});
    });
  }
  // «Тема» (packages/client/src/settings/theme.ts, ShellTheme.java). WebView answers prefers-color-scheme by the app's
  // own theme, so this one question goes to the phone.
  var system = window.RollisleSystem;
  if (system) {
    var DARK = '(prefers-color-scheme: dark)';
    var ask = window.matchMedia;
    var answer = new EventTarget();
    Object.defineProperties(answer, {
      media: { value: DARK },
      matches: {
        get: function () {
          return system.dark();
        },
      },
    });
    window.matchMedia = function (query) {
      return query === DARK ? answer : ask.call(window, query);
    };
    window.rollisleSystemTheme = function () {
      answer.dispatchEvent(new Event('change'));
    };
    window.rollisleTheme = function (choice) {
      call('theme', { choice: choice }).catch(function () {});
    };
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
