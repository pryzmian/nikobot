import { ComponentCommand, type ComponentContext, Middlewares } from 'seyfert';
import { CustomIds } from '../constants';
import { errorNotice, lyricsView, queueView, v2 } from '../music/ui';

/**
 * "Cola" and "Letra" on the "Now playing" message. They only show something, privately, so anyone
 * can press them (no sameVoice).
 */
@Middlewares(['hasPlayer'])
export default class PlayerViews extends ComponentCommand {
    public componentType = 'Button' as const;
    public override customId = new RegExp(`^${CustomIds.player}:(queue|lyrics)$`);

    public async run(ctx: ComponentContext<typeof this.componentType, 'hasPlayer'>) {
        const { player, track } = ctx.metadata.hasPlayer;

        if (ctx.customId.endsWith(':queue')) {
            return ctx.write(v2([queueView(player, 1)], { ephemeral: true }));
        }

        await ctx.deferReply(true);
        const lyrics = await lyricsView(player, track);
        await ctx.editOrReply(
            lyrics ? v2([lyrics], { ephemeral: true }) : errorNotice('No encontré la letra de esta canción.')
        );
    }
}
