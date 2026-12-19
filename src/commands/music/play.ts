import { LoadType } from 'hoshimi';
import { Command, type CommandContext, createStringOption, Declare, Middlewares, Options } from 'seyfert';
import { Colors, Emojis } from '../../constants';
import type { TrackRequesterData } from '../../music/types';
import { infoEmbed, trackLength, trackLink } from '../../music/ui';
import { truncate } from '../../utils/text';

const options = {
    query: createStringOption({
        description: 'Song name, URL or playlist',
        required: true,
        autocomplete: async (interaction) => {
            const query = interaction.getInput().trim();
            if (query.length < 2 || /^https?:\/\//.test(query) || !interaction.client.music.isUsable()) {
                return interaction.respond([]);
            }

            const result = await interaction.client.music.search({ query, requester: null }).catch(() => null);

            const choices = (result?.tracks ?? [])
                .filter((track) => track.info.uri.length <= 100)
                .slice(0, 10)
                .map((track) => ({
                    name: truncate(`${track.info.title} — ${track.info.author} (${trackLength(track)})`, 100),
                    value: track.info.uri
                }));

            return interaction.respond(choices);
        },
        onAutocompleteError: (interaction) => interaction.respond([])
    })
};

@Declare({ name: 'play', description: 'Play a song or playlist', contexts: ['Guild'] })
@Options(options)
@Middlewares(['musicReady', 'inVoice', 'sameVoice'])
export default class PlayCommand extends Command {
    public override async run(ctx: CommandContext<typeof options, 'inVoice'>) {
        if (!ctx.guildId) return;
        await ctx.deferReply();

        const requester: TrackRequesterData = {
            id: ctx.author.id,
            username: ctx.author.globalName ?? ctx.author.username,
            avatarUrl: ctx.author.avatarURL()
        };

        const music = ctx.client.music;
        const result = await music.search({ query: ctx.options.query, requester });

        if (result.loadType === LoadType.Error || result.loadType === LoadType.Empty || !result.tracks.length) {
            const reason = result.exception?.message ?? 'No results found.';
            return ctx.editOrReply({ embeds: [infoEmbed(`${Emojis.error} ${reason}`, Colors.Error)] });
        }

        const player =
            music.getPlayer(ctx.guildId) ??
            music.createPlayer({
                guildId: ctx.guildId,
                voiceId: ctx.metadata.inVoice.channelId,
                textId: ctx.channelId,
                volume: 50,
                selfDeaf: true
            });

        if (!player.connected) await player.connect();

        const isPlaylist = result.loadType === LoadType.Playlist;
        const tracks = isPlaylist ? result.tracks : [result.tracks[0]];
        await player.queue.add(tracks);

        if (!player.playing && !player.paused) await player.play();

        const description = isPlaylist
            ? `${Emojis.success} Queued playlist **${result.playlist?.info.name ?? 'Unknown'}** with \`${tracks.length}\` tracks.`
            : `${Emojis.success} Queued ${trackLink(tracks[0])} \`${trackLength(tracks[0])}\``;

        return ctx.editOrReply({ embeds: [infoEmbed(description)] });
    }
}
