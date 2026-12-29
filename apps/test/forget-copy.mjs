/* global caches */
/**
 * The game keeps a copy of itself on the device and opens from it without a network (spec §25 З980), also inside the
 * apps. The shell's own «No connection» page is then for a player who has no copy yet: call this, right before the start
 * without a network, to be that player.
 */
export const forgetCopy = (page) =>
  page.evaluate(async () => {
    for (const worker of await navigator.serviceWorker.getRegistrations())
      await worker.unregister();
    for (const name of await caches.keys())
      if (name.startsWith('rl-offline-')) await caches.delete(name);
  });
