import { Command, type CommandContext, Declare, Middlewares } from 'seyfert';
import { PlayerActions } from '../../music/actions';
import { infoEmbed } from '../../music/ui';

@Declare({ name: 'pause', description: 'Pause or resume the player', contexts: ['Guild'] })
@Middlewares(['hasPlayer', 'sameVoice'])
export default class PauseCommand extends Command {
    public override async run(ctx: CommandContext<never, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        await ctx.write({ embeds: [infoEmbed(await PlayerActions.togglePause(player))] });
    }
}
