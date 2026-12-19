import type { UsingClient } from 'seyfert';
import { Emojis } from '../constants';
import { infoEmbed } from './ui';

/** Leaves the voice channel if the guild's player is still idle when its timeout fires. */
export async function disconnectIfIdle(client: UsingClient, guildId: string): Promise<void> {
    const player = client.music.getPlayer(guildId);
    if (!player || player.destroyed || player.queue.current || player.playing) return;

    const textId = player.textId;
    await player.destroy({ reason: 'Player-Idle' });

    if (textId) {
        await client.messages
            .write(textId, { embeds: [infoEmbed(`${Emojis.stop} Left the voice channel after being idle.`)] })
            .catch(() => null);
    }
}
