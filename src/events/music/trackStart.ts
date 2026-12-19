import { createEvent } from 'seyfert';
import { sendNowPlaying } from '../../music/nowPlaying';

export default createEvent({
    data: { name: 'trackStart' },
    async run(player, track, _payload, client) {
        if (!track) return;
        await client.musicIdle.cancel(player.guildId);
        await sendNowPlaying(client, player);
    }
});
