import { type QueueJSON, QueueStorageAdapter } from 'hoshimi';
import type { Redis } from 'ioredis';

/**
 * Persists every guild queue in Redis so queues survive a bot restart / redeploy.
 * Combined with NodeLink session resuming, playback can continue where it left off.
 */
export class RedisQueueStorage extends QueueStorageAdapter {
    public override namespace = 'niko:queue';

    public constructor(
        private readonly redis: Redis,
        /** Seconds a stored queue lives without updates. */
        private readonly ttl = 60 * 60 * 12
    ) {
        super();
    }

    private key(key: string): string {
        return this.buildKey(this.namespace, key);
    }

    public async get(key: string): Promise<QueueJSON | undefined> {
        const raw = await this.redis.get(this.key(key));
        return raw ? this.parse(raw) : undefined;
    }

    public async set(key: string, value: QueueJSON): Promise<void> {
        await this.redis.set(this.key(key), this.stringify(value), 'EX', this.ttl);
    }

    public async delete(key: string): Promise<boolean> {
        return (await this.redis.del(this.key(key))) > 0;
    }

    public async clear(): Promise<void> {
        let cursor = '0';
        do {
            const [next, keys] = await this.redis.scan(cursor, 'MATCH', `${this.namespace}*`, 'COUNT', 200);
            cursor = next;
            if (keys.length) await this.redis.unlink(...keys);
        } while (cursor !== '0');
    }

    public async has(key: string): Promise<boolean> {
        return (await this.redis.exists(this.key(key))) > 0;
    }

    public parse(value: unknown): QueueJSON {
        return (typeof value === 'string' ? JSON.parse(value) : value) as QueueJSON;
    }

    public stringify<R = string>(value: unknown): R {
        return (typeof value === 'string' ? value : JSON.stringify(value)) as R;
    }
}
