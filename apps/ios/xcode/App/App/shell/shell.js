// rollisle-shell
// Runs before the page's own scripts in the app's window (Shell.swift, which fills in the options).
(({ origins, haptics, saved }) => {
  // The null origin of about:blank and any other page get nothing.
  if (!origins.includes(`${location.protocol}//${location.host}`)) return;
  const post = (message) => window.webkit.messageHandlers.rollisle.postMessage(message);

  const areas = { local: window.localStorage, session: window.sessionStorage };
  const { setItem, removeItem, clear } = Storage.prototype;
  if (saved == null) {
    // The first start (Swift leaves the empty option out): what the page has is what there is to keep.
    post({ op: 'all', local: { ...areas.local }, session: { ...areas.session } });
  } else {
    for (const [name, area] of Object.entries(areas)) {
      const items = saved[name];
      for (const key of Object.keys(area)) if (!(key in items)) removeItem.call(area, key);
      for (const [key, value] of Object.entries(items))
        if (area.getItem(key) !== value) setItem.call(area, key, value);
    }
  }
  const nameOf = (area) => (area === areas.session ? 'session' : 'local');
  Storage.prototype.setItem = function (key, value) {
    setItem.call(this, key, value);
    post({ op: 'set', area: nameOf(this), key: String(key), value: String(value) });
  };
  Storage.prototype.removeItem = function (key) {
    removeItem.call(this, key);
    post({ op: 'remove', area: nameOf(this), key: String(key) });
  };
  Storage.prototype.clear = function () {
    clear.call(this);
    post({ op: 'clear', area: nameOf(this) });
  };

  // «Тема» in Settings; WebKit then answers prefers-color-scheme by the window's new style.
  window.rollisleTheme = (choice) => post({ op: 'theme', choice });

  if (haptics)
    Object.defineProperty(navigator, 'vibrate', {
      value: (pattern) => {
        // Even places are buzzes, odd ones pauses.
        const buzzes = [pattern].flat().filter((_, i) => i % 2 === 0);
        // Whole milliseconds: Swift reads an integer.
        const ms = Math.round(buzzes.length > 1 ? 100 : (buzzes[0] ?? 0));
        post({ op: 'haptic', ms });
        return true;
      },
    });

  // The web view has a wake lock only in newer systems; this one works in all of them.
  post({ op: 'awake', on: false });
  Object.defineProperty(navigator, 'wakeLock', {
    value: {
      request: async () => {
        const lock = new EventTarget();
        lock.type = 'screen';
        lock.released = false;
        lock.release = async () => {
          if (lock.released) return;
          lock.released = true;
          post({ op: 'awake', on: false });
          lock.dispatchEvent(new Event('release'));
        };
        post({ op: 'awake', on: true });
        return lock;
      },
    },
  });
})(__OPTIONS__);
