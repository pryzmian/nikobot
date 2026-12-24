import { Command, type CommandContext, Declare, Middlewares } from 'seyfert';
import { Emojis } from '../../constants';
import { refreshNowPlaying } from '../../music/nowPlaying';
import { notice } from '../../music/ui';

@Declare({ name: 'autoplay', description: 'Keep playing related tracks when the queue ends', contexts: ['Guild'] })
@Middlewares(['hasPlayer', 'sameVoice'])
export default class AutoplayCommand extends Command {
    public override async run(ctx: CommandContext<never, 'hasPlayer'>) {
        const { player } = ctx.metadata.hasPlayer;
        const enabled = !(await player.data.get('enabledAutoplay'));
        await player.data.set('enabledAutoplay', enabled);
        await ctx.write(notice(`${Emojis.autoplay} Autoplay **${enabled ? 'activado' : 'desactivado'}**.`));
        await refreshNowPlaying(ctx.client, player);
    }
}
