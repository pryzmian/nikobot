import { Command, type CommandContext, createIntegerOption, Declare, Middlewares, Options } from 'seyfert';
import { infoEmbed } from '../../music/ui';

const options = {
    level: createIntegerOption({ description: 'Volume from 0 to 150', required: true, min_value: 0, max_value: 150 })
};

@Declare({ name: 'volume', description: 'Change the player volume', contexts: ['Guild'] })
@Options(options)
@Middlewares(['hasPlayer', 'sameVoice'])
export default class VolumeCommand extends Command {
    public override async run(ctx: CommandContext<typeof options, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        await player.setVolume(ctx.options.level);
        await ctx.write({ embeds: [infoEmbed(`🔊 Volume set to **${ctx.options.level}%**.`)] });
    }
}
