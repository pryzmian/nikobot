import { Command, type CommandContext, Declare, Embed, Middlewares } from 'seyfert';
import { Colors, Emojis } from '../../constants';
import { infoEmbed } from '../../music/ui';
import { truncate } from '../../utils/text';

@Declare({ name: 'lyrics', description: 'Show the lyrics of the current track', contexts: ['Guild'] })
@Middlewares(['hasPlayer'])
export default class LyricsCommand extends Command {
    public override async run(ctx: CommandContext<never, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const { track } = ctx.metadata.hasPlayer;
        await ctx.deferReply();

        // NodeLink ships a lyrics provider; `current()` asks the node for the playing track.
        const lyrics = await player.lyrics.current().catch(() => null);
        const text = lyrics?.text ?? lyrics?.lines.map((line) => line.line).join('\n');

        if (!text) {
            return ctx.editOrReply({
                embeds: [infoEmbed(`${Emojis.error} No lyrics found for this track.`, Colors.Error)]
            });
        }

        const embed = new Embed()
            .setColor(Colors.Primary)
            .setTitle(truncate(`${track.info.title} — ${track.info.author}`, 256))
            .setDescription(truncate(text, 4096))
            .setFooter({ text: `Source: ${lyrics?.provider ?? lyrics?.sourceName ?? 'unknown'}` });

        await ctx.editOrReply({ embeds: [embed] });
    }
}
