/**
 * The rate limiter's counter: one Durable Object per limiter and caller, so every request for that
 * caller is counted in one place and parallel requests cannot each read the same total.
 */

import { DurableObject } from 'cloudflare:workers';

export interface CounterWindow {
  hits: number;
  resetAt: number;
}

const WINDOW_KEY = 'window';

export class RateLimitCounter extends DurableObject {
  // Storage is read and written with no `await` between, so two hits never see the same count.
  async hit(windowMs: number): Promise<CounterWindow> {
    const now = Date.now();
    const current = this.current(now);
    const next: CounterWindow = current
      ? { hits: current.hits + 1, resetAt: current.resetAt }
      : { hits: 1, resetAt: now + windowMs };
    this.ctx.storage.kv.put(WINDOW_KEY, next);
    if (!current) await this.ctx.storage.setAlarm(next.resetAt);
    return next;
  }

  undo(): void {
    const current = this.current(Date.now());
    if (!current) return;
    this.ctx.storage.kv.put(WINDOW_KEY, { ...current, hits: Math.max(0, current.hits - 1) });
  }

  async clear(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  override async alarm(): Promise<void> {
    if (!this.current(Date.now())) await this.ctx.storage.deleteAll();
  }

  private current(now: number): CounterWindow | undefined {
    const stored = this.ctx.storage.kv.get<CounterWindow>(WINDOW_KEY);
    return stored && now < stored.resetAt ? stored : undefined;
  }
}
