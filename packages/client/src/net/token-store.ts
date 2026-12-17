/**
 * Where the guest's session token lives on the device (spec #69 §4, D87, D89). The web keeps it in localStorage, so
 * one browser profile is one guest and every tab shares it; Keychain, Keystore and Electron safeStorage stores come
 * with the app wrappers (D89).
 */
export interface TokenStore {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
}

const TOKEN_KEY = 'rollisle.session';

export class WebTokenStore implements TokenStore {
  private readonly storage: Storage;
  /** Kept when the storage refuses, so this page stays one guest instead of signing in for every join. */
  private memory: string | null = null;

  constructor(storage: Storage) {
    this.storage = storage;
  }

  async get(): Promise<string | null> {
    try {
      const t = this.storage.getItem(TOKEN_KEY);
      return t === null || t === '' ? this.memory : t;
    } catch {
      // Storage blocked (private mode, settings): the guest lasts as long as this page.
      return this.memory;
    }
  }

  async set(token: string): Promise<void> {
    this.memory = token;
    try {
      this.storage.setItem(TOKEN_KEY, token);
    } catch {
      // Not saved: this guest lasts until the tab closes.
    }
  }

  async clear(): Promise<void> {
    this.memory = null;
    try {
      this.storage.removeItem(TOKEN_KEY);
    } catch {
      // Nothing to clear.
    }
  }
}
