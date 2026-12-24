import { ComponentCommand, type ComponentContext, Middlewares } from 'seyfert';
import { CustomIds } from '../constants';
import { applyFilter, isFilterChoice } from '../music/filters';
import { refreshNowPlaying } from '../music/nowPlaying';
import { filtersView, nowPlayingView, v2 } from '../music/ui';

/** The filter menu, on "Now playing" (`filter:select:np`) and on the /filter panel (`filter:select:panel`). */
@Middlewares(['hasPlayer', 'sameVoice'])
export default class FilterSelect extends ComponentCommand {
    public componentType = 'StringSelect' as const;
    public override customId = new RegExp(`^${CustomIds.filter}:select:(np|panel)$`);

    public async run(ctx: ComponentContext<typeof this.componentType, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const [value] = ctx.interaction.values;
        const view = ctx.customId.endsWith(':panel') ? 'panel' : 'np';

        // Applying a filter waits on the node: acknowledge first so Discord doesn't time out.
        await ctx.deferUpdate();
        await applyFilter(player, value && isFilterChoice(value) ? value : 'off');

        const track = player.queue.current;
        if (view === 'panel') {
            await ctx.editResponse(v2([await filtersView(player)]));
            await refreshNowPlaying(ctx.client, player);
        } else if (track) {
            await ctx.editResponse(v2([await nowPlayingView(player, track)]));
            await refreshNowPlaying(ctx.client, player, ctx.interaction.message.id);
        }
    }
}
