import { LoopMode, type Player } from 'hoshimi';

/**
 * Player operations shared by slash commands and the now-playing buttons,
 * so both entry points behave identically. Each returns a user-facing message.
 */
export const PlayerActions = {
    async skip(player: Player): Promise<string> {
        const autoplay = Boolean(await player.data.get('enabledAutoplay'));
        if (!player.queue.size && !autoplay) {
            await player.stop({ destroy: false });
            return 'Skipped. The queue is now empty.';
        }
        await player.skip({ throwError: false });
        return 'Skipped to the next track.';
    },

    async previous(player: Player): Promise<string> {
        const previous = await player.queue.previous(true);
        if (!previous) return 'There is no previous track.';

        if (player.queue.current) await player.queue.unshift(player.queue.current);
        await player.play({ track: previous });
        return 'Playing the previous track.';
    },

    async togglePause(player: Player): Promise<string> {
        const paused = await player.setPaused(!player.paused);
        return paused ? 'Paused the player.' : 'Resumed the player.';
    },

    async shuffle(player: Player): Promise<string> {
        if (player.queue.size < 2) return 'Not enough tracks in the queue to shuffle.';
        await player.queue.shuffle();
        return `Shuffled ${player.queue.size} tracks.`;
    },

    async stop(player: Player): Promise<string> {
        await player.destroy({ reason: 'Player-Requested' });
        return 'Stopped the music and left the voice channel.';
    },

    loopLabel(mode: LoopMode): string {
        return mode === LoopMode.Track ? 'the current track' : mode === LoopMode.Queue ? 'the queue' : 'off';
    }
};
