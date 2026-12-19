import type { Redis } from 'ioredis';

/** Fixed-window rate limiter. Returns the ms to wait, or 0 when the hit is allowed. */
export interface RateLimiter {
    hit(key: string): Promise<number>;
}

export class RedisRateLimiter implements RateLimiter {
    public constructor(
        private readonly redis: Redis,
        private readonly limit: number,
        private readonly windowMs: number,
        private readonly prefix = 'niko:ratelimit'
    ) {}

    public async hit(key: string): Promise<number> {
        const redisKey = `${this.prefix}:${key}`;
        const [[, count], [, ttl]] = (await this.redis.multi().incr(redisKey).pttl(redisKey).exec()) as [
            [null, number],
            [null, number]
        ];

        if (ttl < 0) await this.redis.pexpire(redisKey, this.windowMs);
        return count > this.limit ? Math.max(ttl, 0) : 0;
    }
}

export class MemoryRateLimiter implements RateLimiter {
    private readonly hits = new Map<string, { count: number; resetAt: number }>();

    public constructor(
        private readonly limit: number,
        private readonly windowMs: number
    ) {}

    public async hit(key: string): Promise<number> {
        const now = Date.now();
        const entry = this.hits.get(key);

        if (!entry || entry.resetAt <= now) {
            this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
            if (this.hits.size > 10_000) this.sweep(now);
            return 0;
        }

        entry.count++;
        return entry.count > this.limit ? entry.resetAt - now : 0;
    }

    private sweep(now: number): void {
        for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
    }
}
