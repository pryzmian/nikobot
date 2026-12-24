import { LoopMode } from 'hoshimi';
import { Command, type CommandContext, createIntegerOption, Declare, Middlewares, Options } from 'seyfert';
import { Emojis } from '../../constants';
import { refreshNowPlaying } from '../../music/nowPlaying';
import { loopLabel, notice } from '../../music/ui';

const options = {
    mode: createIntegerOption({
        description: 'What to repeat',
        required: true,
        choices: [
            { name: 'Off', value: LoopMode.Off },
            { name: 'Track', value: LoopMode.Track },
            { name: 'Queue', value: LoopMode.Queue }
        ] as const
    })
};

@Declare({ name: 'loop', description: 'Repeat the current track or the whole queue', contexts: ['Guild'] })
@Options(options)
@Middlewares(['hasPlayer', 'sameVoice'])
export default class LoopCommand extends Command {
    public override async run(ctx: CommandContext<typeof options, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        player.setLoop(ctx.options.mode);
        await ctx.write(notice(`${Emojis.loop} Repetir: **${loopLabel(ctx.options.mode)}**.`));
        await refreshNowPlaying(ctx.client, player);
    }
}
