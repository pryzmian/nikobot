import { createEvent } from 'seyfert';
import { errorNotice, trackLink } from '../../music/ui';

export default createEvent({
    data: { name: 'trackError' },
    async run(player, track, payload, client) {
        client.logger.warn(`[music] Track error in ${player.guildId}:`, payload.exception);
        if (!player.textId || !track) return;

        await client.messages
            .write(
                player.textId,
                errorNotice(`No pude reproducir ${trackLink(track)}, la salto.`, { ephemeral: false })
            )
            .catch(() => null);
    }
});
