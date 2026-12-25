import type { Player, Track } from 'hoshimi';
import { createMiddleware } from 'seyfert';

/** Ensures the author is in a voice channel. Exposes the channel id on `ctx.metadata.inVoice`. */
export const inVoice = createMiddleware<{ channelId: string }>(async ({ context, next, stop }) => {
    if (!context.guildId || !context.member) return stop('Esto solo funciona en un servidor.');

    const state = await context.client.cache.voiceStates?.get(context.member.id, context.guildId);
    if (!state?.channelId) return stop('Tienes que estar en un canal de voz.');

    next({ channelId: state.channelId });
});

/** If the bot already has a player in this guild, the author must share its voice channel. */
export const sameVoice = createMiddleware<void>(async ({ context, next, stop }) => {
    if (!context.guildId || !context.member) return stop('Esto solo funciona en un servidor.');

    const player = context.client.music.getPlayer(context.guildId);
    if (!player?.voiceId) return next();

    const state = await context.client.cache.voiceStates?.get(context.member.id, context.guildId);
    if (state?.channelId !== player.voiceId) return stop(`Tienes que estar en <#${player.voiceId}> para hacer eso.`);

    next();
});

/** Requires an active player with a current track; exposes both on `ctx.metadata.hasPlayer`. */
export const hasPlayer = createMiddleware<{ player: Player; track: Track }>(({ context, next, stop }) => {
    const player = context.guildId ? context.client.music.getPlayer(context.guildId) : undefined;
    const track = player?.queue.current;
    if (!player || !track) return stop('No hay nada sonando ahora mismo.');
    next({ player, track });
});

/** Requires the music node to be connected. */
export const musicReady = createMiddleware<void>(({ context, next, stop }) => {
    if (!context.client.music.isUsable())
        return stop('El servidor de música no está disponible ahora mismo. Inténtalo más tarde.');
    next();
});
