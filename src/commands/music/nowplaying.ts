import { Command, type CommandContext, Declare, Middlewares } from 'seyfert';
import { formatDuration, nowPlayingEmbed, playerControls, progressBar } from '../../music/ui';

@Declare({ name: 'nowplaying', description: 'Show the track that is playing', contexts: ['Guild'] })
@Middlewares(['hasPlayer'])
export default class NowPlayingCommand extends Command {
    public override async run(ctx: CommandContext<never, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const { track } = ctx.metadata.hasPlayer;
        const embed = nowPlayingEmbed(track, player);

        if (!track.info.isStream) {
            const bar = progressBar(player.position, track.info.length);
            embed.addFields({
                name: 'Progress',
                value: `\`${formatDuration(player.position)}\` ${bar} \`${formatDuration(track.info.length)}\``
            });
        }

        await ctx.write({ embeds: [embed], components: [playerControls(player.paused)] });
    }
}
