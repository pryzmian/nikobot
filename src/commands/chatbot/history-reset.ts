import { Command, type CommandContext, createStringOption, Declare, Options } from 'seyfert';
import { Colors, Emojis } from '../../constants';
import { env } from '../../env';
import { errorNotice, notice } from '../../utils/messages';

const options = {
    'server-id': createStringOption({
        description: 'Bot owners only: reset another server by id',
        min_length: 17,
        max_length: 20
    })
};

@Declare({
    name: 'history-reset',
    description: 'Reset the chatbot conversation history for this server',
    contexts: ['Guild'],
    defaultMemberPermissions: ['ManageGuild']
})
@Options(options)
export default class HistoryResetCommand extends Command {
    public override async run(ctx: CommandContext<typeof options>) {
        const target = ctx.options['server-id'];

        if (target && !env.OWNER_IDS.includes(ctx.author.id)) {
            return ctx.write(errorNotice('Solo los dueños del bot pueden reiniciar el historial de otros servidores.'));
        }

        const guildId = target ?? ctx.guildId;
        if (!guildId) return;
        const reset = await ctx.client.chatbot.reset(guildId);

        await ctx.write(
            reset
                ? notice(`${Emojis.success} Historial del chat reiniciado para \`${guildId}\`.`, {
                      color: Colors.Success,
                      ephemeral: true
                  })
                : errorNotice(`No hay historial del chat para \`${guildId}\`.`)
        );
    }
}
