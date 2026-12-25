import type { UsingClient } from 'seyfert';
import { Emojis } from '../constants';
import { countHumans } from './emptyChannel';
import type { IdleReason } from './types';
import { notice } from './ui';

const MESSAGES: Record<IdleReason, string> = {
    queueEnd: `${Emojis.stop} Salí del canal de voz por inactividad.`,
    empty: `${Emojis.stop} Salí del canal de voz porque nadie estaba escuchando.`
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
        await client.messages.write(textId, notice(MESSAGES[reason])).catch(() => null);
    }
}
