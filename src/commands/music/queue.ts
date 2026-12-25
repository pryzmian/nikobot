import { Command, type CommandContext, createIntegerOption, Declare, Middlewares, Options } from 'seyfert';
import { queueView, v2 } from '../../music/ui';

const options = {
    page: createIntegerOption({ description: 'Page to show', min_value: 1 })
};

/** Private (ephemeral): the buttons and menus let you page through and edit the queue without spamming the channel. */
@Declare({ name: 'queue', description: 'Show and manage the upcoming tracks', contexts: ['Guild'] })
@Options(options)
@Middlewares(['hasPlayer'])
export default class QueueCommand extends Command {
    public override async run(ctx: CommandContext<typeof options, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        await ctx.write(v2([queueView(player, ctx.options.page ?? 1)], { ephemeral: true }));
    }
}
