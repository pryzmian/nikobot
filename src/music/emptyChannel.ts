import type { Player } from 'hoshimi';
import type { UsingClient } from 'seyfert';
import { Emojis } from '../constants';
import { env } from '../env';
import { formatDuration, notice } from './ui';

/** A voice change that the cache may not have applied yet when our handler runs. */
export interface VoiceChange {
    userId: string;
    channelId: string | null;
}

async function isBot(client: UsingClient, userId: string): Promise<boolean> {
    if (userId === client.botId) return true;
    // Voice state updates carry the member, so Seyfert caches the user. Unknown users count as humans,
    // which errs on the side of staying in the channel.
    const user = await client.cache.users?.get(userId);
    return user?.bot ?? false;
}

/** Number of non-bot users in `channelId`, applying `change` on top of the (possibly stale) cache. */
export async function countHumans(
    client: UsingClient,
    guildId: string,
    channelId: string,
    change?: VoiceChange
): Promise<number> {
    const states = (await client.cache.voiceStates?.values(guildId)) ?? [];
    const userIds = new Set(states.filter((state) => state.channelId === channelId).map((state) => state.userId));

    if (change) {
        if (change.channelId === channelId) userIds.add(change.userId);
        else userIds.delete(change.userId);
    }

    let humans = 0;
    for (const userId of userIds) if (!(await isBot(client, userId))) humans++;
    return humans;
}

async function notify(client: UsingClient, player: Player, text: string): Promise<void> {
    if (!player.textId) return;
    await client.messages.write(player.textId, notice(text)).catch(() => null);
}

/**
 * Re-evaluates the player's voice channel after someone joins or leaves it (or the bot is moved).
 * - Emptied: pause, and leave after MUSIC_EMPTY_TIMEOUT_MS unless someone comes back.
 * - Someone came back: cancel that, resume if we paused, or restore the "queue ended" timeout.
 */
export async function checkVoiceChannel(client: UsingClient, player: Player, change?: VoiceChange): Promise<void> {
    if (!player.voiceId || player.destroyed) return;

    const humans = await countHumans(client, player.guildId, player.voiceId, change);
    const aloneSince = await player.data.get('aloneSince');

    if (humans === 0 && !aloneSince) {
        await player.data.set('aloneSince', Date.now());

        const pausedNow = player.playing && !player.paused;
        if (pausedNow) {
            await player.setPaused(true);
            await player.data.set('pausedByEmpty', true);
        }

        await client.musicIdle.schedule(player.guildId, env.MUSIC_EMPTY_TIMEOUT_MS, 'empty');
        const leaving = `Me iré en ${formatDuration(env.MUSIC_EMPTY_TIMEOUT_MS)} si nadie entra a <#${player.voiceId}>.`;
        await notify(
            client,
            player,
            `${Emojis.pause} Se fueron todos${pausedNow ? ', así que pausé la música' : ''}. ${leaving}`
        );
        return;
    }

    if (humans > 0 && aloneSince) {
        await player.data.delete('aloneSince');

        if (player.queue.current) {
            await client.musicIdle.cancel(player.guildId);
        } else {
            // The queue had ended before (or while) the channel was empty: go back to the normal idle timeout.
            await client.musicIdle.schedule(player.guildId, env.MUSIC_IDLE_TIMEOUT_MS, 'queueEnd');
        }

        if (await player.data.get('pausedByEmpty')) {
            await player.data.delete('pausedByEmpty');
            await player.setPaused(false);
            await notify(client, player, `${Emojis.resume} ¡Bienvenido de vuelta! Reanudo la música.`);
        }
    }
}
