import { Command, type CommandContext, Declare, Middlewares } from 'seyfert';
import { Emojis } from '../../constants';
import { PlayerActions } from '../../music/actions';
import { refreshNowPlaying } from '../../music/nowPlaying';
import { notice } from '../../music/ui';

@Declare({ name: 'shuffle', description: 'Shuffle the queue', contexts: ['Guild'] })
@Middlewares(['hasPlayer', 'sameVoice'])
export default class ShuffleCommand extends Command {
    public override async run(ctx: CommandContext<never, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        await ctx.write(notice(`${Emojis.shuffle} ${await PlayerActions.shuffle(player)}`));
        await refreshNowPlaying(ctx.client, player);
    }
}
