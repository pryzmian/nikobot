import { ComponentCommand, type ComponentContext, Middlewares } from 'seyfert';
import { PLAYER_BUTTON_PREFIX } from '../constants';
import { PlayerActions } from '../music/actions';
import { infoEmbed, nowPlayingEmbed, type PlayerButtonAction, playerControls } from '../music/ui';

/** Handles every button of the "Now playing" message: `player:<action>`. */
@Middlewares(['hasPlayer', 'sameVoice'])
export default class PlayerControls extends ComponentCommand {
    public componentType = 'Button' as const;
    public override customId = new RegExp(`^${PLAYER_BUTTON_PREFIX}:(previous|pause|skip|stop|shuffle)$`);

    public async run(ctx: ComponentContext<typeof this.componentType, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const action = ctx.customId.split(':')[1] as PlayerButtonAction;

        switch (action) {
            case 'pause': {
                await PlayerActions.togglePause(player);
                // Refresh the message in place so the pause/resume button reflects the new state.
                return ctx.update({
                    embeds: [nowPlayingEmbed(ctx.metadata.hasPlayer.track, player)],
                    components: [playerControls(player.paused)]
                });
            }
            case 'previous':
            case 'skip':
            case 'shuffle':
            case 'stop': {
                const handlers = {
                    previous: PlayerActions.previous,
                    skip: PlayerActions.skip,
                    shuffle: PlayerActions.shuffle,
                    stop: PlayerActions.stop
                };
                const message = await handlers[action](player);
                return ctx.write({
                    embeds: [infoEmbed(`${message} *(by ${ctx.author.toString()})*`)]
                });
            }
        }
    }
}
