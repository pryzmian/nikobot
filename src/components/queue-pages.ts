import { ComponentCommand, type ComponentContext, Middlewares } from 'seyfert';
import { CustomIds } from '../constants';
import { queueView, v2 } from '../music/ui';

/** Page buttons of the queue view: `queue:page:<n>:<slot>`. Reading the queue needs no voice channel. */
@Middlewares(['hasPlayer'])
export default class QueuePages extends ComponentCommand {
    public componentType = 'Button' as const;
    public override customId = new RegExp(`^${CustomIds.queue}:page:\\d+:\\w+$`);

    public async run(ctx: ComponentContext<typeof this.componentType, 'hasPlayer'>) {
        const page = Number(ctx.customId.split(':')[2]);
        await ctx.update(v2([queueView(ctx.metadata.hasPlayer.player, page)]));
    }
}
