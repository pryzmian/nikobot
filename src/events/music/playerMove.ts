import { createEvent } from 'seyfert';
import { checkVoiceChannel } from '../../music/emptyChannel';

/** The bot was dragged into another channel: it may now be alone, or no longer alone. */
export default createEvent({
    data: { name: 'playerMove' },
    async run(player, _oldChannelId, _newChannelId, client) {
        await checkVoiceChannel(client, player);
    }
});
