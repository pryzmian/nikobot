import { ComponentCommand, type ComponentContext, Middlewares } from 'seyfert';
import { CustomIds } from '../constants';
import { PlayerActions } from '../music/actions';
import { refreshNowPlaying } from '../music/nowPlaying';
import { nextLoopMode, nowPlayingView, type PlayerAction, v2, volumeAfter } from '../music/ui';

/**
 * Buttons of the "Now playing" message that change the player: `player:<action>`.
 * Only someone in the bot's voice channel can use them (sameVoice). The message is re-rendered in place.
 */
@Middlewares(['hasPlayer', 'sameVoice'])
export default class PlayerControls extends ComponentCommand {
    public componentType = 'Button' as const;
    public override customId = new RegExp(
        `^${CustomIds.player}:(previous|pause|skip|shuffle|stop|loop|autoplay|voldown|volup)$`
    );

    public async run(ctx: ComponentContext<typeof this.componentType, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const action = ctx.customId.split(':')[1] as Exclude<PlayerAction, 'queue' | 'lyrics'>;

        switch (action) {
            // These replace the current track (or end the session): trackStart / playerDestroy send or
            // delete the "Now playing" message, so there is nothing to re-render here.
            case 'previous':
            case 'skip':
            case 'stop': {
                await ctx.deferUpdate();
                await PlayerActions[action](player);
                return;
            }
            case 'pause':
                await PlayerActions.togglePause(player);
                break;
            case 'shuffle':
                await PlayerActions.shuffle(player);
                break;
            case 'loop':
                player.setLoop(nextLoopMode(player.loop));
                break;
            case 'autoplay':
                await player.data.set('enabledAutoplay', !(await player.data.get('enabledAutoplay')));
                break;
            case 'voldown':
            case 'volup':
                await player.setVolume(volumeAfter(player, action));
                break;
        }

        const track = player.queue.current;
        if (!track) return ctx.deferUpdate();
        await ctx.update(v2([await nowPlayingView(player, track)]));
        // Pressed on a /nowplaying copy: keep the real "Now playing" message in step too.
        await refreshNowPlaying(ctx.client, player, ctx.interaction.message.id);
    }
}
