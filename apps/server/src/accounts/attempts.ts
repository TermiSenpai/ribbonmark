import { Refusal } from "../refusal.ts";

const WINDOW_MS = 15 * 60_000;
/**
 * Someone who forgot the password has a few attempts. The address and the name have their own, larger, for
 * whoever tries many names, or the same one from many places.
 */
const LIMITS = { both: 6, address: 40, name: 60 };
const MANY = 10_000;

type Count = { times: number; since: number };

/** Counts the passwords that were wrong. In memory: a server that starts again forgets them. */
export class Attempts {
  private readonly counts = new Map<string, Count>();

  /** Counts one, before looking whether it is right. Refuses when there have been too many. */
  start(address: string, name: string, now = Date.now()): { succeed: () => void } {
    this.forgetOld(now);
    const keys = [
      [`${address} ${name}`, LIMITS.both],
      [`address ${address}`, LIMITS.address],
      [`name ${name}`, LIMITS.name],
    ] as const;
    if (keys.some(([key, limit]) => (this.counts.get(key)?.times ?? 0) >= limit))
      throw new Refusal("account.tooManyAttempts");
    for (const [key] of keys) {
      const count = this.counts.get(key) ?? { times: 0, since: now };
      count.times += 1;
      this.counts.set(key, count);
    }
    return {
      succeed: () => {
        this.counts.delete(keys[0][0]);
        for (const [key] of keys.slice(1)) {
          const count = this.counts.get(key);
          if (count) count.times -= 1;
        }
      },
    };
  }

  private forgetOld(now: number) {
    for (const [key, { since }] of this.counts) {
      if (now - since >= WINDOW_MS || this.counts.size > MANY) this.counts.delete(key);
    }
  }
}
