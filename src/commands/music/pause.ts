import { Command, type CommandContext, Declare, Middlewares } from 'seyfert';
import { Emojis } from '../../constants';
import { PlayerActions } from '../../music/actions';
import { refreshNowPlaying } from '../../music/nowPlaying';
import { notice } from '../../music/ui';

@Declare({ name: 'pause', description: 'Pause or resume the player', contexts: ['Guild'] })
@Middlewares(['hasPlayer', 'sameVoice'])
export default class PauseCommand extends Command {
    public override async run(ctx: CommandContext<never, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const message = await PlayerActions.togglePause(player);
        await ctx.write(notice(`${player.paused ? Emojis.pause : Emojis.resume} ${message}`));
        await refreshNowPlaying(ctx.client, player);
    }
}
