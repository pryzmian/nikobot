import type { Player } from 'hoshimi';
import type { UsingClient } from 'seyfert';
import { nowPlayingView, v2 } from './ui';

/** Deletes the last "Now playing" message of the player, if any. */
export async function clearNowPlaying(client: UsingClient, player: Player): Promise<void> {
    const messageId = await player.data.get('nowPlayingMessageId');
    if (!messageId || !player.textId) return;

    await player.data.delete('nowPlayingMessageId');
    await client.messages.delete(messageId, player.textId).catch(() => null);
}

/** Replaces the "Now playing" message with one for the current track. */
export async function sendNowPlaying(client: UsingClient, player: Player): Promise<void> {
    const track = player.queue.current;
    if (!track || !player.textId) return;

    await clearNowPlaying(client, player);

    const message = await client.messages
        .write(player.textId, v2([await nowPlayingView(player, track)]))
        .catch((error: unknown) => {
            client.logger.warn(`[music] Could not send now playing in ${player.textId}:`, error);
            return null;
        });

    if (message) await player.data.set('nowPlayingMessageId', message.id);
}

/**
 * Re-renders the "Now playing" message in place after a change made elsewhere (a command, the chatbot,
 * the queue view), so its volume, loop, filter and "up next" lines stay true. Never throws.
 * `exceptMessageId`: the message an interaction already updated itself.
 */
export async function refreshNowPlaying(client: UsingClient, player: Player, exceptMessageId?: string): Promise<void> {
    const track = player.queue.current;
    const messageId = await player.data.get('nowPlayingMessageId');
    if (!track || !messageId || !player.textId || messageId === exceptMessageId) return;

    await client.messages
        .edit(messageId, player.textId, v2([await nowPlayingView(player, track)]))
        .catch((error: unknown) => client.logger.debug(`[music] Could not refresh now playing:`, error));
}
