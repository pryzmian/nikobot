import { RedisAdapter } from '@slipher/redis-adapter';
import { Redis } from 'ioredis';

const MIN_MAJOR_VERSION = 8;

/**
 * Seyfert's cache (guilds, channels, members, voice states...) kept in Redis instead of the process memory.
 *
 * It is emptied on every start: the gateway re-sends every guild right after connecting, so nothing is lost,
 * and entries of guilds the bot left while offline don't linger. Needs Redis 8 or newer.
 */
export class RedisCache extends RedisAdapter {
    public constructor(url: string, onError: (error: unknown) => void) {
        // No dots in the namespace: Seyfert uses them to separate key segments.
        super({ redisOptions: { url }, namespace: 'niko-cache' });
        // node-redis reconnects by itself, but an 'error' event without a listener would crash the whole bot.
        this.client.on('error', onError);
    }

    public override async start(): Promise<void> {
        await super.start();
        await this.flush();
    }

    public async close(): Promise<void> {
        if (this.client.isOpen) await this.client.quit();
    }
}

/**
 * The Redis cache when Redis can hold it, else `null` (Seyfert then keeps its cache in memory).
 * Older servers lack commands the adapter's scripts use: they fail on the first write, not on connect.
 */
export async function createRedisCache(
    url: string,
    logger: { info(...args: unknown[]): void; warn(...args: unknown[]): void }
): Promise<RedisCache | null> {
    const probe = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 });
    // The failure is reported by connect() below; without a listener ioredis also prints it as unhandled.
    probe.on('error', () => null);
    try {
        await probe.connect();
        const version = /redis_version:(\S+)/.exec(await probe.info('server'))?.[1] ?? '0';
        if (Number.parseInt(version, 10) < MIN_MAJOR_VERSION) {
            logger.warn(
                `[infra] Redis ${version} is too old for Seyfert's Redis cache (needs ${MIN_MAJOR_VERSION}+): cache kept in memory. ` +
                    'Use the redis:8 image, or set REDIS_CACHE=false to silence this.'
            );
            return null;
        }
        logger.info(`[infra] Seyfert cache: Redis ${version}`);
        return new RedisCache(url, (error) => logger.warn('[infra] Seyfert cache: Redis connection error:', error));
    } catch (error) {
        logger.warn('[infra] Could not reach Redis for the Seyfert cache: cache kept in memory.', error);
        return null;
    } finally {
        probe.disconnect();
    }
}
