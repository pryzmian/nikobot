import { Command, type CommandContext, createStringOption, Declare, MessageFlags, Options } from 'seyfert';
import { Colors, Emojis } from '../../constants';
import { env } from '../../env';
import { infoEmbed } from '../../music/ui';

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
            return ctx.write({
                flags: MessageFlags.Ephemeral,
                embeds: [infoEmbed(`${Emojis.error} Only bot owners can reset other servers.`, Colors.Error)]
            });
        }

        const guildId = target ?? ctx.guildId;
        if (!guildId) return;
        const reset = await ctx.client.chatbot.reset(guildId);

        await ctx.write({
            flags: MessageFlags.Ephemeral,
            embeds: [
                reset
                    ? infoEmbed(`${Emojis.success} Chat history reset for \`${guildId}\`.`, Colors.Success)
                    : infoEmbed(`${Emojis.error} There is no chat history for \`${guildId}\`.`, Colors.Error)
            ]
        });
    }
}
