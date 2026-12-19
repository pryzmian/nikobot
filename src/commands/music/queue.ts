import { Track } from 'hoshimi';
import { Command, type CommandContext, createIntegerOption, Declare, Embed, Middlewares, Options } from 'seyfert';
import { Colors } from '../../constants';
import { formatDuration, trackLength, trackLink } from '../../music/ui';

const PAGE_SIZE = 10;

const options = {
    page: createIntegerOption({ description: 'Page to show', min_value: 1 })
};

@Declare({ name: 'queue', description: 'Show the upcoming tracks', contexts: ['Guild'] })
@Options(options)
@Middlewares(['hasPlayer'])
export default class QueueCommand extends Command {
    public override async run(ctx: CommandContext<typeof options, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const { current, tracks } = player.queue;

        const pages = Math.max(1, Math.ceil(tracks.length / PAGE_SIZE));
        const page = Math.min(ctx.options.page ?? 1, pages);
        const start = (page - 1) * PAGE_SIZE;

        const lines = tracks.slice(start, start + PAGE_SIZE).map((track, index) => {
            // Unresolved tracks (lazy playlists) only carry partial info.
            const title = track instanceof Track ? trackLink(track) : track.info.title;
            return `\`${start + index + 1}.\` ${title}`;
        });

        const totalMs = tracks.reduce((total, track) => total + (track.info.length ?? 0), 0);

        const embed = new Embed()
            .setColor(Colors.Primary)
            .setTitle('Queue')
            .setDescription(
                [
                    current ? `**Now playing:** ${trackLink(current)} \`${trackLength(current)}\`\n` : '',
                    lines.length ? lines.join('\n') : '*The queue is empty.*'
                ].join('\n')
            )
            .setFooter({ text: `Page ${page}/${pages} • ${tracks.length} tracks • ${formatDuration(totalMs)}` });

        await ctx.write({ embeds: [embed] });
    }
}
