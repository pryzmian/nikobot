import { createEvent } from 'seyfert';
import { Emojis } from '../../constants';
import { env } from '../../env';
import { clearNowPlaying } from '../../music/nowPlaying';
import { notice } from '../../music/ui';

export default createEvent({
    data: { name: 'queueEnd' },
    async run(player, _queue, client) {
        await clearNowPlaying(client, player);

        if (player.textId) {
            await client.messages
                .write(
                    player.textId,
                    notice(`${Emojis.music} Se acabó la cola. Usa \`/play\` o pídeme una canción para seguir.`)
                )
                .catch(() => null);
        }

        // Leave after MUSIC_IDLE_TIMEOUT_MS unless something starts playing (trackStart cancels it).
        // If the channel is already empty, the shorter "empty" timeout is pending: keep that one.
        if (await player.data.get('aloneSince')) return;
        await client.musicIdle.schedule(player.guildId, env.MUSIC_IDLE_TIMEOUT_MS, 'queueEnd');
    }
});
