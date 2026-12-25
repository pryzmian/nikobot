import type { HoshimiEvents } from 'hoshimi';
import { Client, config, definePlugins, type ParseClient } from 'seyfert';
import { createRedisCache } from './cache/RedisCache';
import { env } from './env';
import { middlewares } from './middlewares';
import { chatbotPlugin } from './plugins/chatbot';
import { infrastructurePlugin } from './plugins/infrastructure';
import { musicPlugin } from './plugins/music';
import { onCommandRunError, onComponentRunError, onInternalError, onMiddlewaresError } from './utils/errors';
import './music/types';

const plugins = definePlugins(infrastructurePlugin, musicPlugin, chatbotPlugin);

const client = new Client({
    plugins,
    commands: {
        defaults: { onRunError: onCommandRunError, onMiddlewaresError, onInternalError }
    },
    components: {
        defaults: { onRunError: onComponentRunError, onMiddlewaresError, onInternalError }
    },
    allowedMentions: { parse: ['users'], replied_user: false },
    getRC: () =>
        config.bot({
            debug: true,
            token: env.DISCORD_TOKEN,
            intents: ['Guilds', 'GuildVoiceStates', 'GuildMessages', 'MessageContent'],
            locations: {
                // `src` when running through tsx (dev), `dist` after `tsc` (prod).
                base: __filename.endsWith('.ts') ? 'src' : 'dist',
                commands: 'commands',
                components: 'components',
                events: 'events'
            }
        })
});

async function main() {
    // With Redis, Seyfert's cache lives there instead of in memory (the bot's own memory stays flat as guilds grow).
    const cache = env.REDIS_URL && env.REDIS_CACHE ? await createRedisCache(env.REDIS_URL, client.logger) : null;
    client.setServices({ middlewares, ...(cache ? { cache: { adapter: cache } } : {}) });

    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        process.once(signal, async () => {
            client.logger.info(`Received ${signal}, shutting down...`);
            await client.close().catch(() => null);
            await cache?.close().catch(() => null);
            process.exit(0);
        });
    }

    await client.start();
}

main().catch((error) => {
    client.logger.fatal('Failed to start:', error);
    process.exit(1);
});

/** Turns Hoshimi's `{ event: [args] }` map into Seyfert's `{ event: (...args) => void }` map. */
type HoshimiCustomEvents = {
    [K in keyof HoshimiEvents]: (...args: HoshimiEvents[K]) => void;
};

declare module 'seyfert' {
    interface SeyfertRegistry {
        client: ParseClient<Client<true>>;
        middlewares: typeof middlewares;
        plugins: typeof plugins;
    }

    // The cache may live in Redis (src/cache/RedisCache.ts): type every cache read as a promise, so none is used unawaited.
    interface InternalOptions {
        asyncCache: true;
    }

    // Every Hoshimi event becomes a typed Seyfert custom event (see src/music/NikoHoshimi.ts).
    interface CustomEvents extends HoshimiCustomEvents {}
}
