import type { Player, Track } from 'hoshimi';
import { createMiddleware } from 'seyfert';

/** Ensures the author is in a voice channel. Exposes the channel id on `ctx.metadata.inVoice`. */
export const inVoice = createMiddleware<{ channelId: string }>(async ({ context, next, stop }) => {
    if (!context.guildId || !context.member) return stop('This command can only be used in a server.');

    const state = await context.client.cache.voiceStates?.get(context.member.id, context.guildId);
    if (!state?.channelId) return stop('You need to be in a voice channel.');

    next({ channelId: state.channelId });
});

/** If the bot already has a player in this guild, the author must share its voice channel. */
export const sameVoice = createMiddleware<void>(async ({ context, next, stop }) => {
    if (!context.guildId || !context.member) return stop('This command can only be used in a server.');

    const player = context.client.music.getPlayer(context.guildId);
    if (!player?.voiceId) return next();

    const state = await context.client.cache.voiceStates?.get(context.member.id, context.guildId);
    if (state?.channelId !== player.voiceId) return stop(`You need to be in <#${player.voiceId}> to do that.`);

    next();
});

/** Requires an active player with a current track; exposes both on `ctx.metadata.hasPlayer`. */
export const hasPlayer = createMiddleware<{ player: Player; track: Track }>(({ context, next, stop }) => {
    const player = context.guildId ? context.client.music.getPlayer(context.guildId) : undefined;
    const track = player?.queue.current;
    if (!player || !track) return stop('Nothing is playing right now.');
    next({ player, track });
});

/** Requires the music node to be connected. */
export const musicReady = createMiddleware<void>(({ context, next, stop }) => {
    if (!context.client.music.isUsable()) return stop('The music node is not available right now, try again later.');
    next();
});
