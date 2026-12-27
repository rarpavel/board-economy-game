/**
 * Network audit r7 M3 (spec §25 З394): after an emergency rollback the open tabs ran the rolled-back client until a
 * manual reload. Between matches the page reloads once for a server build other than its own.
 */
import { describe, expect, it } from 'vitest';
import { noteServerBuild, reloadBuild, reloadOnce, serverBuildSeen } from './bundle.ts';

const OLD = 'aaaaaaa1111111';
const NEW = 'bbbbbbb2222222';

describe('reloadBuild', () => {
  it('names the server build when it differs from this client', () => {
    expect(reloadBuild(OLD, NEW, '/')).toBe(OLD);
    expect(reloadBuild(NEW, OLD, '/')).toBe(NEW);
  });

  it('is null for the same build, before any room, and with a dev build on either side', () => {
    expect(reloadBuild(NEW, NEW, '/')).toBeNull();
    expect(reloadBuild(null, NEW, '/')).toBeNull();
    expect(reloadBuild('dev', NEW, '/')).toBeNull();
    expect(reloadBuild(NEW, 'dev', '/')).toBeNull();
  });

  it('is null on a per-build copy, which goes back to `/` on its own', () => {
    expect(reloadBuild(NEW, OLD, `/b/${OLD}/`)).toBeNull();
  });
});

describe('the server build a room named', () => {
  it('is kept for the hub', () => {
    noteServerBuild(OLD);
    expect(serverBuildSeen()).toBe(OLD);
  });
});

describe('reloadOnce: at most one try per pair of builds', () => {
  const C = 'ccccccc3333333';

  it('reloads the first time and keeps the pair', () => {
    expect(reloadOnce(null, C, OLD)).toEqual({ reload: true, next: `${C}>${OLD}` });
  });

  it('a page that came back the same from the cache does not reload again', () => {
    const first = reloadOnce(null, C, OLD).next;
    expect(reloadOnce(first, C, OLD)).toEqual({ reload: false, next: first });
  });

  it('two slots of a rollout naming different builds: one try each, then never again', () => {
    let mark: string | null = null;
    let reloads = 0;
    for (const server of [OLD, NEW, OLD, NEW, OLD]) {
      const once = reloadOnce(mark, C, server);
      if (once.reload) reloads += 1;
      mark = once.next;
    }
    expect(reloads).toBe(2);
  });

  it('a rollback to the build already tried from another client still reloads', () => {
    const mark = reloadOnce(null, NEW, OLD).next;
    expect(reloadOnce(mark, C, OLD).reload).toBe(true);
  });

  it('keeps a bounded mark', () => {
    let mark: string | null = null;
    for (let i = 0; i < 20; i++) mark = reloadOnce(mark, C, `${i}`.padStart(7, 'a')).next;
    expect(mark?.split(',').length).toBe(8);
  });
});
