import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { ActivityType, createEvent, PresenceUpdateStatus } from 'seyfert';
import { env } from '../../env';

export default createEvent({
    data: { name: 'botReady', once: true },
    async run(user, client) {
        client.logger.info(`Logged in as ${user.username}`);

        // Hoshimi connects to NodeLink once it knows who the bot is.
        client.music.init({ id: user.id, username: user.username });

        client.gateway.setPresence({
            status: PresenceUpdateStatus.Online,
            activities: [{ name: 'music & your questions', type: ActivityType.Listening }],
            since: null,
            afk: false
        });

        // Only uploads when the command definitions changed since the last boot (compared with the cache file).
        try {
            await mkdir(dirname(env.COMMANDS_CACHE_PATH), { recursive: true });
            await client.uploadCommands({ cachePath: env.COMMANDS_CACHE_PATH });
        } catch (error) {
            // An unwritable cache (e.g. a read-only folder in Docker) must not leave the commands un-uploaded.
            client.logger.warn(`[commands] Cache at ${env.COMMANDS_CACHE_PATH} unusable, uploading without it:`, error);
            await client.uploadCommands();
        }
    }
});
