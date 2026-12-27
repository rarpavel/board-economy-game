// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { checkoutUrl } from '../net/shop.ts';

// Scenario audit r3 g6 H-1: the release build talks to `/game` on the page's own origin (deploy/playtest/Dockerfile).
describe('checkoutUrl on a release build', () => {
  const page = 'https://play.example/shop';

  it('puts a server path under the /game endpoint', () => {
    expect(checkoutUrl('/game', '/dev/fake-checkout/s1', page)).toBe(
      'https://play.example/game/dev/fake-checkout/s1',
    );
    expect(checkoutUrl('/game/', '/dev/fake-checkout/s1', page)).toBe(
      'https://play.example/game/dev/fake-checkout/s1',
    );
  });

  it("keeps a provider's full URL as it is", () => {
    expect(checkoutUrl('/game', 'https://pay.provider.example/c/abc?x=1', page)).toBe(
      'https://pay.provider.example/c/abc?x=1',
    );
  });

  it('still refuses anything but a web page', () => {
    expect(checkoutUrl('/game', 'javascript:alert(1)', page)).toBeNull();
    expect(checkoutUrl('/game', '//evil.example/x', page)).toBeNull();
    expect(checkoutUrl('/game', 'relative/x', page)).toBeNull();
  });

  it('works with a full dev endpoint and the page default', () => {
    expect(checkoutUrl('http://s:2567', '/dev/fake-checkout/s1')).toBe(
      'http://s:2567/dev/fake-checkout/s1',
    );
  });
});
