import { Command, type CommandContext, Declare, Middlewares } from 'seyfert';
import { errorNotice, lyricsView, v2 } from '../../music/ui';

@Declare({ name: 'lyrics', description: 'Show the lyrics of the current track', contexts: ['Guild'] })
@Middlewares(['hasPlayer'])
export default class LyricsCommand extends Command {
    public override async run(ctx: CommandContext<never, 'hasPlayer'>) {
        const { player, track } = ctx.metadata.hasPlayer;
        await ctx.deferReply();

        const lyrics = await lyricsView(player, track);
        await ctx.editOrReply(
            lyrics ? v2([lyrics]) : errorNotice('No encontré la letra de esta canción.', { ephemeral: false })
        );
    }
}
