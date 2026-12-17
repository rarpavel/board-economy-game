import { describe, expect, it } from 'vitest';
import { PARTICLE_CAP, PARTICLE_CAP_LOW_POWER, ParticlePool } from './particles.ts';

describe('ParticlePool (#79)', () => {
  it('never makes more than 40 objects, and reuses released ones', () => {
    let hidden = 0;
    const pool = new ParticlePool(
      () => ({}),
      () => (hidden += 1),
    );
    const got = Array.from({ length: 100 }, () => pool.acquire());
    expect(got.filter((p) => p !== null)).toHaveLength(PARTICLE_CAP);
    expect(pool.size).toBe(PARTICLE_CAP);
    for (const p of got) if (p !== null) pool.release(p);
    expect(hidden).toBe(PARTICLE_CAP);
    for (let i = 0; i < 1000; i++) {
      const p = pool.acquire();
      if (p !== null) pool.release(p);
    }
    expect(pool.size).toBe(PARTICLE_CAP);
  });

  it('holds 16 in low power, also after switching down with particles live', () => {
    const low = new ParticlePool(
      () => ({}),
      () => undefined,
      true,
    );
    expect(Array.from({ length: 50 }, () => low.acquire()).filter(Boolean)).toHaveLength(
      PARTICLE_CAP_LOW_POWER,
    );
    const pool = new ParticlePool(
      () => ({}),
      () => undefined,
    );
    for (let i = 0; i < 30; i++) pool.acquire();
    pool.setLowPower(true);
    expect(pool.acquire()).toBeNull();
    expect(pool.active).toBe(30);
  });
});
