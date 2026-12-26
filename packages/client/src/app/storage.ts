/**
 * The device's localStorage and the tab's sessionStorage, made safe to use whatever the browser allows.
 *
 * A blocked storage (private modes, «block site data», storage policies) throws on access, and a full one throws on
 * write. Either used to stop the page: a blank screen before the first render, or a lost first-launch step (compat
 * audit r1 H2, M4). Here a storage the page cannot reach is replaced by one that lives in the page, and a write the
 * device refuses is kept in the page instead, so the game goes on for this visit. The first-launch steps then run
 * every launch and keep their answers in memory (#94: the age gate fails closed).
 */

class PageSafeStorage implements Storage {
  /** Writes the device refused, or every write when there is no device storage. Read before the device. */
  private readonly page = new Map<string, string>();

  [name: string]: unknown;

  private readonly device: Storage | null;

  constructor(device: Storage | null) {
    this.device = device;
  }

  get length(): number {
    return this.keys().length;
  }

  key(index: number): string | null {
    return this.keys()[index] ?? null;
  }

  getItem(key: string): string | null {
    const kept = this.page.get(key);
    if (kept !== undefined) return kept;
    try {
      return this.device?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  setItem(key: string, value: string): void {
    try {
      if (this.device === null) throw new Error('no device storage');
      this.device.setItem(key, value);
      this.page.delete(key);
    } catch {
      this.page.set(key, value);
      // The old value would come back after a reload; drop it (and free its space).
      try {
        this.device?.removeItem(key);
      } catch {
        // Blocked: there is no old value to come back.
      }
    }
  }

  /** The device holds `value` under `key` (not only this page). */
  keptOnDevice(key: string, value: string): boolean {
    if (this.page.has(key)) return false;
    try {
      return this.device?.getItem(key) === value;
    } catch {
      return false;
    }
  }

  /** Another tab wrote this key (a `storage` event): the device has the newer value now. */
  forget(key: string | null): void {
    if (key === null) this.page.clear();
    else this.page.delete(key);
  }

  removeItem(key: string): void {
    this.page.delete(key);
    try {
      this.device?.removeItem(key);
    } catch {
      // Nothing to remove from a storage the page cannot reach.
    }
  }

  clear(): void {
    this.page.clear();
    try {
      this.device?.clear();
    } catch {
      // As above.
    }
  }

  private keys(): string[] {
    const out = new Set(this.page.keys());
    try {
      const d = this.device;
      if (d !== null) {
        for (let i = 0; i < d.length; i++) {
          const k = d.key(i);
          if (k !== null) out.add(k);
        }
      }
    } catch {
      // Only the page's own keys.
    }
    return [...out];
  }
}

function reach(get: () => Storage): Storage | null {
  try {
    const s = get();
    // Some browsers hand out the object but throw on use.
    s.getItem('rl.probe');
    return s;
  } catch {
    return null;
  }
}

let device: Storage | null = null;
let tab: Storage | null = null;

/** localStorage of this browser profile, or a page-only stand-in. Never throws. */
export function deviceStorage(): Storage {
  if (device === null) {
    const d = new PageSafeStorage(reach(() => window.localStorage));
    window.addEventListener('storage', (e) => {
      // Only localStorage events reach other tabs' writes; a blocked storage sends none.
      if (e.storageArea !== null && e.storageArea === reach(() => window.localStorage))
        d.forget(e.key);
    });
    device = d;
  }
  return device;
}

/** sessionStorage of this tab, or a page-only stand-in. Never throws. */
export function tabStorage(): Storage {
  tab ??= new PageSafeStorage(reach(() => window.sessionStorage));
  return tab;
}

/**
 * Writes `value` under `key` in the tab's storage and tells whether it reached the browser's sessionStorage, so it
 * outlives a reload (false when the storage is blocked or full and the value lives only in this page).
 */
export function keepInTabOverReload(key: string, value: string): boolean {
  const s = tabStorage();
  s.setItem(key, value);
  return s instanceof PageSafeStorage && s.keptOnDevice(key, value);
}

const RELOAD_PROBE = 'rl.reloadProbe';

/**
 * Compat audit r2 M4: a reload comes back to the match only when the tab keeps the seat and the device keeps the
 * sign-in. With a blocked or full storage it does not, so the reload cards must not promise it.
 */
export function matchSurvivesReload(): boolean {
  return [deviceStorage(), tabStorage()].every((s) => {
    if (!(s instanceof PageSafeStorage)) return false;
    s.setItem(RELOAD_PROBE, '1');
    const kept = s.keptOnDevice(RELOAD_PROBE, '1');
    s.removeItem(RELOAD_PROBE);
    return kept;
  });
}

/** For tests: wrap the given storages (null = blocked) instead of the window's. */
export function resetStoragesForTest(local?: Storage | null, session?: Storage | null): void {
  device = local === undefined ? null : new PageSafeStorage(local);
  tab = session === undefined ? null : new PageSafeStorage(session);
}
