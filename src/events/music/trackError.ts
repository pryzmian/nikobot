import { createEvent } from 'seyfert';
import { Colors, Emojis } from '../../constants';
import { infoEmbed, trackLink } from '../../music/ui';

export default createEvent({
    data: { name: 'trackError' },
    async run(player, track, payload, client) {
        client.logger.warn(`[music] Track error in ${player.guildId}:`, payload.exception);
        if (!player.textId || !track) return;

        await client.messages
            .write(player.textId, {
                embeds: [infoEmbed(`${Emojis.error} Could not play ${trackLink(track)}, skipping it.`, Colors.Error)]
            })
            .catch(() => null);
    }
});
