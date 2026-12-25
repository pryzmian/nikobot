import { Command, type CommandContext, createStringOption, Declare, Middlewares, Options } from 'seyfert';
import { Emojis } from '../../constants';
import { refreshNowPlaying } from '../../music/nowPlaying';
import type { TrackRequesterData } from '../../music/types';
import { errorNotice, notice, trackLength, trackLink } from '../../music/ui';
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

        const result = await ctx.client.musicController.enqueue({
            guildId: ctx.guildId,
            voiceChannelId: ctx.metadata.inVoice.channelId,
            textChannelId: ctx.channelId,
            query: ctx.options.query,
            requester
        });

        if (!result.ok) {
            return ctx.editOrReply(errorNotice(result.reason, { ephemeral: false }));
        }

        const { tracks, playlistName } = result;
        const description = playlistName
            ? `${Emojis.success} Playlist **${playlistName}** añadida: \`${tracks.length}\` canciones.`
            : `${Emojis.success} Añadida ${trackLink(tracks[0])} \`${trackLength(tracks[0])}\``;

        await ctx.editOrReply(notice(description));
        // Already playing: the "up next" line of the now playing message changed.
        if (!result.startedPlaying) {
            const player = ctx.client.music.getPlayer(ctx.guildId);
            if (player) await refreshNowPlaying(ctx.client, player);
        }
    }
}
