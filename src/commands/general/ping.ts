import { State } from 'hoshimi';
import { Command, type CommandContext, Declare } from 'seyfert';
import { notice } from '../../utils/messages';

@Declare({ name: 'ping', description: 'Show the bot latency' })
export default class PingCommand extends Command {
    public override async run(ctx: CommandContext) {
        const gateway = ctx.client.gateway.latency;
        const [node] = ctx.client.music.nodeManager.nodes.values();

        const lines = [
            `🏓 Gateway: **${Number.isFinite(gateway) ? `${Math.round(gateway)}ms` : 'measuring...'}**`,
            `🎵 Music node: **${node ? `${node.id} (${node.state === State.Connected ? 'connected' : 'offline'})` : 'none'}**`
        ];

        await ctx.write(notice(lines.join('\n')));
    }
}
