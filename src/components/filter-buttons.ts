import { ComponentCommand, type ComponentContext, Middlewares } from 'seyfert';
import { CustomIds } from '../constants';
import { applyFilter, isFilterChoice } from '../music/filters';
import { refreshNowPlaying } from '../music/nowPlaying';
import { filtersView, v2 } from '../music/ui';

/** The /filter panel's buttons: `filter:apply:<preset>` (pressing the active one turns it off) and `filter:reset`. */
@Middlewares(['hasPlayer', 'sameVoice'])
export default class FilterButtons extends ComponentCommand {
    public componentType = 'Button' as const;
    public override customId = new RegExp(`^${CustomIds.filter}:(apply:[\\w-]+|reset)$`);

    public async run(ctx: ComponentContext<typeof this.componentType, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const [, action, preset] = ctx.customId.split(':');

        const current = await player.data.get('activeFilter');
        const choice = action === 'reset' || preset === current || !preset || !isFilterChoice(preset) ? 'off' : preset;

        await ctx.deferUpdate();
        await applyFilter(player, choice);
        await ctx.editResponse(v2([await filtersView(player)]));
        await refreshNowPlaying(ctx.client, player);
    }
}
