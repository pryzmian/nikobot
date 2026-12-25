import { Command, type CommandContext, createIntegerOption, Declare, Middlewares, Options } from 'seyfert';
import { Emojis } from '../../constants';
import { refreshNowPlaying } from '../../music/nowPlaying';
import { MAX_VOLUME, notice } from '../../music/ui';

const options = {
    level: createIntegerOption({
        description: `Volume from 0 to ${MAX_VOLUME}`,
        required: true,
        min_value: 0,
        max_value: MAX_VOLUME
    })
};

@Declare({ name: 'volume', description: 'Change the player volume', contexts: ['Guild'] })
@Options(options)
@Middlewares(['hasPlayer', 'sameVoice'])
export default class VolumeCommand extends Command {
    public override async run(ctx: CommandContext<typeof options, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        await player.setVolume(ctx.options.level);
        await ctx.write(notice(`${Emojis.volumeUp} Volumen: **${ctx.options.level}%**.`));
        await refreshNowPlaying(ctx.client, player);
    }
}
