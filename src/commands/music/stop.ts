import { Command, type CommandContext, Declare, Middlewares } from 'seyfert';
import { Emojis } from '../../constants';
import { PlayerActions } from '../../music/actions';
import { notice } from '../../music/ui';

@Declare({ name: 'stop', description: 'Stop the music, clear the queue and leave', contexts: ['Guild'] })
@Middlewares(['hasPlayer', 'sameVoice'])
export default class StopCommand extends Command {
    public override async run(ctx: CommandContext<never, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        await ctx.write(notice(`${Emojis.stop} ${await PlayerActions.stop(player)}`));
    }
}
