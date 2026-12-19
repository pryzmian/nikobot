import type { UsingClient } from 'seyfert';
import { Emojis } from '../constants';
import { countHumans } from './emptyChannel';
import type { IdleReason } from './types';
import { infoEmbed } from './ui';

const MESSAGES: Record<IdleReason, string> = {
    queueEnd: `${Emojis.stop} Left the voice channel after being idle.`,
    empty: `${Emojis.stop} Left the voice channel because nobody was listening.`
};

/** Runs when an idle timeout fires. Re-checks the condition, since things may have changed meanwhile. */
export async function disconnectIfIdle(client: UsingClient, guildId: string, reason: IdleReason): Promise<void> {
    const player = client.music.getPlayer(guildId);
    if (!player || player.destroyed) return;

    if (reason === 'queueEnd' && (player.queue.current || player.playing)) return;
    if (reason === 'empty' && player.voiceId && (await countHumans(client, guildId, player.voiceId)) > 0) return;

    const textId = player.textId;
    await player.destroy({ reason: reason === 'empty' ? 'Player-Empty' : 'Player-Idle' });

    if (textId) {
        await client.messages.write(textId, { embeds: [infoEmbed(MESSAGES[reason])] }).catch(() => null);
    }
}
