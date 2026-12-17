/**
 * Particle pool (#79 decision 2, D4-M9): particles are reused, never allocated per frame. At most 40 live objects,
 * 16 in low-power mode; a request over the cap is dropped (the effect gets thinner, the frame stays on time).
 */
export const PARTICLE_CAP = 40;
export const PARTICLE_CAP_LOW_POWER = 16;

export class ParticlePool<T> {
  private readonly free: T[] = [];
  private readonly live = new Set<T>();
  private created = 0;
  private cap: number;
  private readonly make: () => T;
  private readonly hide: (p: T) => void;

  constructor(make: () => T, hide: (p: T) => void, lowPower = false) {
    this.make = make;
    this.hide = hide;
    this.cap = lowPower ? PARTICLE_CAP_LOW_POWER : PARTICLE_CAP;
  }

  /** Objects ever made by this pool (never above the cap in force when they were made). */
  get size(): number {
    return this.created;
  }

  get active(): number {
    return this.live.size;
  }

  setLowPower(lowPower: boolean): void {
    this.cap = lowPower ? PARTICLE_CAP_LOW_POWER : PARTICLE_CAP;
  }

  /** A particle to show, or null when the cap is reached. */
  acquire(): T | null {
    if (this.live.size >= this.cap) return null;
    let p = this.free.pop();
    if (p === undefined) {
      if (this.created >= this.cap) return null;
      p = this.make();
      this.created += 1;
    }
    this.live.add(p);
    return p;
  }

  release(p: T): void {
    if (!this.live.delete(p)) return;
    this.hide(p);
    this.free.push(p);
  }
}
