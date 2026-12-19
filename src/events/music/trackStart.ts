import { createEvent } from 'seyfert';
import { sendNowPlaying } from '../../music/nowPlaying';

export default createEvent({
    data: { name: 'trackStart' },
    async run(player, track, _payload, client) {
        if (!track) return;
        // Playing again: drop a pending "queue ended" timeout, but not an "empty channel" one.
        if (!(await player.data.get('aloneSince'))) await client.musicIdle.cancel(player.guildId);
        await sendNowPlaying(client, player);
    }
});
