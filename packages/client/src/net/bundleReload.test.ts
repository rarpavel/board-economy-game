/**
 * Network audit r7 M3 (spec §25 З394): after an emergency rollback the open tabs ran the rolled-back client until a
 * manual reload. Between matches the page reloads once for a server build other than its own.
 */
import { describe, expect, it } from 'vitest';
import { noteServerBuild, reloadBuild, serverBuildSeen } from './bundle.ts';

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
