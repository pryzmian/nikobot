import { createEvent } from 'seyfert';
import { clearNowPlaying } from '../../music/nowPlaying';

export default createEvent({
    data: { name: 'playerDestroy' },
    async run(player, reason, client) {
        client.logger.debug(`[music] Player destroyed in ${player.guildId}: ${reason}`);
        await Promise.allSettled([client.musicIdle.cancel(player.guildId), clearNowPlaying(client, player)]);
    }
});
