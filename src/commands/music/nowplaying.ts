import { Command, type CommandContext, Declare, Middlewares } from 'seyfert';
import { nowPlayingView, v2 } from '../../music/ui';

@Declare({ name: 'nowplaying', description: 'Show the track that is playing', contexts: ['Guild'] })
@Middlewares(['hasPlayer'])
export default class NowPlayingCommand extends Command {
    public override async run(ctx: CommandContext<never, 'hasPlayer'>) {
        const { player, track } = ctx.metadata.hasPlayer;
        await ctx.write(v2([await nowPlayingView(player, track)]));
    }
}
