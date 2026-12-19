import { createEvent } from 'seyfert';
import { sendNowPlaying } from '../../music/nowPlaying';

export default createEvent({
    data: { name: 'trackStart' },
    async run(player, track, _payload, client) {
        if (!track) return;
        await sendNowPlaying(client, player);
    }
});
