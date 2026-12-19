import { createEvent } from 'seyfert';
import { Emojis } from '../../constants';
import { clearNowPlaying } from '../../music/nowPlaying';
import { infoEmbed } from '../../music/ui';

/** How long the bot waits in an empty queue before leaving the voice channel. */
const IDLE_TIMEOUT_MS = 3 * 60_000;
const idleTimers = new Map<string, NodeJS.Timeout>();

export default createEvent({
    data: { name: 'queueEnd' },
    async run(player, _queue, client) {
        await clearNowPlaying(client, player);

        if (player.textId) {
            await client.messages
                .write(player.textId, {
                    embeds: [infoEmbed(`${Emojis.music} The queue has ended. Use \`/play\` to add more songs!`)]
                })
                .catch(() => null);
        }

        clearTimeout(idleTimers.get(player.guildId));
        idleTimers.set(
            player.guildId,
            setTimeout(async () => {
                idleTimers.delete(player.guildId);
                const current = client.music.getPlayer(player.guildId);
                if (current && !current.destroyed && !current.queue.current && !current.playing) {
                    await current.destroy().catch(() => null);
                }
            }, IDLE_TIMEOUT_MS).unref()
        );
    }
});
