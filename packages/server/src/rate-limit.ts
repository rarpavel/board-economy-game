/** Token bucket per socket (spec v9 §16 D83: 10 messages per second, bursts of 20). */
export const RATE_PER_SEC = 10;
export const BURST = 20;

export class TokenBucket {
  private tokens: number;
  private at: number;

  private readonly ratePerSec: number;
  private readonly burst: number;

  constructor(now: number, ratePerSec = RATE_PER_SEC, burst = BURST) {
    this.ratePerSec = ratePerSec;
    this.burst = burst;
    this.tokens = burst;
    this.at = now;
  }

  /** Takes one token at time `now` (ms); false = over the limit. */
  take(now: number): boolean {
    const elapsed = Math.max(0, now - this.at);
    this.at = now;
    this.tokens = Math.min(this.burst, this.tokens + (elapsed * this.ratePerSec) / 1000);
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
