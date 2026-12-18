/**
 * The device's localStorage, or a page-only stand-in when the browser blocks it (private modes, storage policies).
 * The first-launch steps then run every launch and keep their answers in memory (#94: the age gate fails closed).
 */
type DeviceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function memoryStorage(): DeviceStorage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

let device: DeviceStorage | null = null;

export function deviceStorage(): DeviceStorage {
  if (device !== null) return device;
  try {
    const s = window.localStorage;
    // Some browsers hand out the object but throw on use.
    s.getItem('rl.probe');
    device = s;
  } catch {
    device = memoryStorage();
  }
  return device;
}
