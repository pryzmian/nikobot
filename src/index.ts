import type { HoshimiEvents } from 'hoshimi';
import { Client, config, definePlugins, type ParseClient } from 'seyfert';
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

client.setServices({ middlewares });

client.start().catch((error) => {
    client.logger.fatal('Failed to start:', error);
    process.exit(1);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, async () => {
        client.logger.info(`Received ${signal}, shutting down...`);
        await client.close().catch(() => null);
        process.exit(0);
    });
}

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

    // Every Hoshimi event becomes a typed Seyfert custom event (see src/music/NikoHoshimi.ts).
    interface CustomEvents extends HoshimiCustomEvents {}
}
