import type { Player } from 'hoshimi';
import { ComponentCommand, type ComponentContext, Middlewares } from 'seyfert';
import { CustomIds } from '../constants';
import { stopRepeatingTrack } from '../music/actions';
import { refreshNowPlaying } from '../music/nowPlaying';
import { errorNotice, queueView, trackKey, v2 } from '../music/ui';

/**
 * Menu values are `<queue index>:<track key>`. The queue may have changed since the menu was drawn
 * (a skip, another user's edit), so each choice is checked against the track now at that index.
 */
function resolveChoices(player: Player, values: string[]): number[] {
    return values
        .map((value) => {
            const [index, key] = value.split(':');
            const position = Number(index);
            const track = player.queue.tracks[position];
            return track && trackKey(track) === key ? position : -1;
        })
        .filter((position) => position >= 0);
}

/** "Saltar a…" (`queue:jump:<page>`) and "Quitar canciones…" (`queue:remove:<page>`) in the queue view. */
@Middlewares(['hasPlayer', 'sameVoice'])
export default class QueueSelects extends ComponentCommand {
    public componentType = 'StringSelect' as const;
    public override customId = new RegExp(`^${CustomIds.queue}:(jump|remove):\\d+$`);

    public async run(ctx: ComponentContext<typeof this.componentType, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const [, action, page] = ctx.customId.split(':');
        const positions = resolveChoices(player, ctx.interaction.values);

        if (!positions.length) {
            // Stale menu: show the queue as it is now and say why nothing happened.
            await ctx.update(v2([queueView(player, Number(page))]));
            return ctx.followup(errorNotice('La cola cambió mientras elegías. Vuelve a intentarlo.'));
        }

        if (action === 'jump') {
            // `to: n` skips n tracks: to land on the track at index i, skip i + 1 (the current one included).
            stopRepeatingTrack(player);
            await player.skip({ to: positions[0] + 1, throwError: false });
            await ctx.update(v2([queueView(player, 1)]));
            return;
        }

        // Highest index first, so earlier removals don't shift the later ones.
        for (const position of [...positions].sort((a, b) => b - a)) await player.queue.splice(position, 1);
        await ctx.update(v2([queueView(player, Number(page))]));
        await refreshNowPlaying(ctx.client, player);
    }
}
