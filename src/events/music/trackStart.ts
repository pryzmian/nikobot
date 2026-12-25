import { createEvent } from 'seyfert';
import { ensureUpcoming, rememberPlayed } from '../../music/autoplay';
import { refreshNowPlaying, sendNowPlaying } from '../../music/nowPlaying';

export default createEvent({
    data: { name: 'trackStart' },
    async run(player, track, _payload, client) {
        if (!track) return;
        // Playing again: drop a pending "queue ended" timeout, but not an "empty channel" one.
        if (!(await player.data.get('aloneSince'))) await client.musicIdle.cancel(player.guildId);
        await rememberPlayed(player, track);
        await sendNowPlaying(client, player);

        // Last song of the queue with autoplay on: pick the next ones now, so "up next" shows them.
        const added = await ensureUpcoming(player).catch((error: unknown) => {
            client.logger.warn('[music] Autoplay could not fill ahead:', error);
            return 0;
        });
        if (added) await refreshNowPlaying(client, player);
    }
});
