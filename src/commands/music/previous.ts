import { Command, type CommandContext, Declare, Middlewares } from 'seyfert';
import { Emojis } from '../../constants';
import { PlayerActions } from '../../music/actions';
import { notice } from '../../music/ui';

@Declare({ name: 'previous', description: 'Play the previous track again', contexts: ['Guild'] })
@Middlewares(['hasPlayer', 'sameVoice'])
export default class PreviousCommand extends Command {
    public override async run(ctx: CommandContext<never, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        await ctx.write(notice(`${Emojis.previous} ${await PlayerActions.previous(player)}`));
    }
}
