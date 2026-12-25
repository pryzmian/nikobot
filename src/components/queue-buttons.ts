import { ComponentCommand, type ComponentContext, Middlewares } from 'seyfert';
import { CustomIds } from '../constants';
import { PlayerActions } from '../music/actions';
import { refreshNowPlaying } from '../music/nowPlaying';
import { queueView, v2 } from '../music/ui';

/** "Mezclar" and "Vaciar cola" in the queue view: `queue:(shuffle|clear):<page>`. */
@Middlewares(['hasPlayer', 'sameVoice'])
export default class QueueButtons extends ComponentCommand {
    public componentType = 'Button' as const;
    public override customId = new RegExp(`^${CustomIds.queue}:(shuffle|clear):\\d+$`);

    public async run(ctx: ComponentContext<typeof this.componentType, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const [, action, page] = ctx.customId.split(':');

        if (action === 'shuffle') await PlayerActions.shuffle(player);
        else await player.queue.clear();

        // Clearing leaves one page; shuffling keeps the page the user was on.
        await ctx.update(v2([queueView(player, action === 'clear' ? 1 : Number(page))]));
        await refreshNowPlaying(ctx.client, player);
    }
}
