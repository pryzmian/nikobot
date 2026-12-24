import { Command, type CommandContext, createStringOption, Declare, Middlewares, Options } from 'seyfert';
import { Emojis } from '../../constants';
import {
    AUTOPLAY_MODE_LIST,
    AUTOPLAY_MODES,
    type AutoplayMode,
    ensureUpcoming,
    getAutoplayMode,
    setAutoplayMode
} from '../../music/autoplay';
import { refreshNowPlaying } from '../../music/nowPlaying';
import { notice } from '../../music/ui';

const options = {
    mode: createStringOption({
        description: 'What to play when the queue runs out (leave empty to turn it on or off)',
        choices: AUTOPLAY_MODE_LIST.map((mode) => ({
            name: `${AUTOPLAY_MODES[mode].label} — ${AUTOPLAY_MODES[mode].description}`,
            value: mode
        }))
    })
};

@Declare({
    name: 'autoplay',
    description: 'Keep the music going with related tracks when the queue ends',
    contexts: ['Guild']
})
@Options(options)
@Middlewares(['hasPlayer', 'sameVoice'])
export default class AutoplayCommand extends Command {
    public override async run(ctx: CommandContext<typeof options, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const mode =
            (ctx.options.mode as AutoplayMode | undefined) ??
            ((await getAutoplayMode(player)) === 'off' ? 'similar' : 'off');

        await ctx.deferReply();
        await setAutoplayMode(player, mode);
        const added = await ensureUpcoming(player);

        await ctx.editOrReply(
            notice(
                mode === 'off'
                    ? `${Emojis.autoplay} Autoplay **desactivado**.`
                    : `${Emojis.autoplay} Autoplay: **${AUTOPLAY_MODES[mode].label}**. ${AUTOPLAY_MODES[mode].description}` +
                          (added ? `\n-# Añadí ${added} canciones a la cola.` : '')
            )
        );
        await refreshNowPlaying(ctx.client, player);
    }
}
