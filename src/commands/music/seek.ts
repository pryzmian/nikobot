import { Command, type CommandContext, createStringOption, Declare, Middlewares, Options } from 'seyfert';
import { errorNotice, formatDuration, notice } from '../../music/ui';

/** Parses `90`, `1:30` or `1:02:03` into milliseconds. */
function parseTimestamp(input: string): number | null {
    const parts = input.trim().split(':').map(Number);
    if (!parts.length || parts.length > 3 || parts.some((part) => !Number.isInteger(part) || part < 0)) return null;
    return parts.reduce((total, part) => total * 60 + part, 0) * 1000;
}

const options = {
    position: createStringOption({ description: 'Where to jump to, e.g. 1:30', required: true, max_length: 10 })
};

@Declare({ name: 'seek', description: 'Jump to a position in the current track', contexts: ['Guild'] })
@Options(options)
@Middlewares(['hasPlayer', 'sameVoice'])
export default class SeekCommand extends Command {
    public override async run(ctx: CommandContext<typeof options, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const { track } = ctx.metadata.hasPlayer;
        const position = parseTimestamp(ctx.options.position);

        if (!track.info.isSeekable) {
            return ctx.write(errorNotice('No se puede adelantar ni retroceder esta canción.'));
        }
        if (position === null || position > track.info.length) {
            return ctx.write(errorNotice(`Usa un tiempo entre 0:00 y ${formatDuration(track.info.length)}.`));
        }

        await player.seek(position);
        await ctx.write(notice(`⏩ Saltando a **${formatDuration(position)}**.`));
    }
}
