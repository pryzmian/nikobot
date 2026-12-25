import { LoopMode, type Player } from 'hoshimi';
import { noteSkip } from './autoplay';

/** While a track repeats, Hoshimi queues it again when it ends, even if skipped: moving on turns that off. */
export function stopRepeatingTrack(player: Player): void {
    if (player.loop === LoopMode.Track) player.setLoop(LoopMode.Off);
}

/**
 * Player operations shared by slash commands and the now-playing buttons,
 * so both entry points behave identically. Each returns a user-facing message.
 */
export const PlayerActions = {
    async skip(player: Player): Promise<string> {
        await noteSkip(player);
        stopRepeatingTrack(player);
        const autoplay = Boolean(await player.data.get('enabledAutoplay'));
        if (!player.queue.size && !autoplay) {
            await player.stop({ destroy: false });
            return 'Saltada. La cola quedó vacía.';
        }
        await player.skip({ throwError: false });
        return 'Saltada: pasando a la siguiente canción.';
    },

    async previous(player: Player): Promise<string> {
        const previous = await player.queue.previous(true);
        if (!previous) return 'No hay una canción anterior.';

        if (player.queue.current) await player.queue.unshift(player.queue.current);
        await player.play({ track: previous });
        return 'Volviendo a la canción anterior.';
    },

    async togglePause(player: Player): Promise<string> {
        const paused = await player.setPaused(!player.paused);
        return paused ? 'Música en pausa.' : 'Música reanudada.';
    },

    async shuffle(player: Player): Promise<string> {
        if (player.queue.size < 2) return 'No hay suficientes canciones en la cola para mezclar.';
        await player.queue.shuffle();
        return `Mezcladas ${player.queue.size} canciones.`;
    },

    async stop(player: Player): Promise<string> {
        await player.destroy({ reason: 'Player-Requested' });
        return 'Música detenida. Salí del canal de voz.';
    }
};
