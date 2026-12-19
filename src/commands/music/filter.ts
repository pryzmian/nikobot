import type { Player } from 'hoshimi';
import { Command, type CommandContext, createStringOption, Declare, Middlewares, Options } from 'seyfert';
import { infoEmbed } from '../../music/ui';

/** Each preset starts from a clean slate so presets never stack in surprising ways. */
const PRESETS = {
    off: async (_player: Player) => {},
    nightcore: async (player: Player) => void (await player.filterManager.setNightcore()),
    vaporwave: async (player: Player) => void (await player.filterManager.setVaporwave()),
    bassboost: async (player: Player) =>
        void (await player.filterManager.setEQBand([0.2, 0.15, 0.1, 0.05, 0].map((gain, band) => ({ band, gain })))),
    karaoke: async (player: Player) => void (await player.filterManager.setKaraoke()),
    tremolo: async (player: Player) => void (await player.filterManager.setTremolo({ frequency: 4, depth: 0.6 })),
    '8d': async (player: Player) => void (await player.filterManager.set('rotation', { rotationHz: 0.2 }))
} as const;

type PresetName = keyof typeof PRESETS;

const options = {
    preset: createStringOption({
        description: 'Audio filter to apply',
        required: true,
        choices: (Object.keys(PRESETS) as PresetName[]).map((name) => ({ name, value: name }))
    })
};

@Declare({ name: 'filter', description: 'Apply an audio filter preset', contexts: ['Guild'] })
@Options(options)
@Middlewares(['hasPlayer', 'sameVoice'])
export default class FilterCommand extends Command {
    public override async run(ctx: CommandContext<typeof options, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const preset = ctx.options.preset as PresetName;
        await ctx.deferReply();

        await player.filterManager.reset();
        await PRESETS[preset](player);

        await ctx.editOrReply({
            embeds: [infoEmbed(preset === 'off' ? '🎛️ Filters cleared.' : `🎛️ Applied the **${preset}** filter.`)]
        });
    }
}
