/* global location, history, URLSearchParams, BroadcastChannel, window, sessionStorage */
// Issue 109: where Google, Apple and Discord come back (server accounts/social.ts). The result is in the fragment;
// a popup hands it to the game over a BroadcastChannel and closes; the same window keeps it for the app
// (src/net/social.ts resumeSocialReturn) and goes back to the game. The fragment never stays in the history.
(function () {
  var fragment = location.hash.replace(/^#/, '');
  history.replaceState(null, '', location.pathname);
  var popup = new URLSearchParams(fragment).get('popup') === '1';
  if (popup && typeof BroadcastChannel === 'function') {
    var channel = new BroadcastChannel('rl-social');
    channel.postMessage(fragment);
    channel.close();
    window.close();
    return;
  }
  try {
    sessionStorage.setItem('rl.socialReturn', fragment);
  } catch {
    // Storage off: the player starts again from the game.
  }
  location.replace('/');
})();
