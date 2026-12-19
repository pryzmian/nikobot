import { Redis } from 'ioredis';
import mongoose from 'mongoose';
import { createPlugin } from 'seyfert';
import { env } from '../env';

/**
 * Owns the external connections (MongoDB, Redis). Other plugins `import` it so they are
 * set up after it and can read `client.redis` in their own factories.
 */
export const infrastructurePlugin = createPlugin({
    name: 'niko:infrastructure',
    client: {
        /** `null` when REDIS_URL is not set: features fall back to in-memory implementations. */
        redis: (): Redis | null =>
            env.REDIS_URL ? new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 3 }) : null
    },
    async setup(client) {
        await mongoose.connect(env.MONGODB_URI);
        client.logger.info('[infra] Connected to MongoDB');

        if (client.redis) {
            await client.redis.connect();
            client.logger.info('[infra] Connected to Redis');
        } else {
            client.logger.warn('[infra] REDIS_URL not set: queues and rate limits are kept in memory');
        }
    },
    async teardown(client) {
        await Promise.allSettled([mongoose.disconnect(), client.redis?.quit()]);
    }
});
