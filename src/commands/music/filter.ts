import { Command, type CommandContext, createStringOption, Declare, Middlewares, Options } from 'seyfert';
import { Emojis } from '../../constants';
import { applyFilter, FILTER_CHOICES, FILTER_PRESETS, type FilterChoice, filterLabel } from '../../music/filters';
import { refreshNowPlaying } from '../../music/nowPlaying';
import { filtersView, notice, v2 } from '../../music/ui';

const options = {
    preset: createStringOption({
        description: 'Filter to apply right away (leave empty to open the filters panel)',
        choices: FILTER_CHOICES.map((choice) => ({
            name: choice === 'off' ? 'Off' : FILTER_PRESETS[choice].label,
            value: choice
        }))
    })
};

@Declare({ name: 'filter', description: 'Audio filters: open the panel or apply a preset', contexts: ['Guild'] })
@Options(options)
@Middlewares(['hasPlayer', 'sameVoice'])
export default class FilterCommand extends Command {
    public override async run(ctx: CommandContext<typeof options, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const preset = ctx.options.preset as FilterChoice | undefined;

        if (!preset) return ctx.write(v2([await filtersView(player)]));

        await ctx.deferReply();
        await applyFilter(player, preset);
        await ctx.editOrReply(
            notice(
                preset === 'off'
                    ? `${Emojis.filter} Filtros quitados.`
                    : `${Emojis.filter} Filtro **${filterLabel(preset)}** aplicado.`
            )
        );
        await refreshNowPlaying(ctx.client, player);
    }
}
