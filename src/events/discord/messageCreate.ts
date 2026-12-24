import { createEvent } from 'seyfert';
import { Colors, Emojis } from '../../constants';
import { notice } from '../../utils/messages';

/**
 * Mention the bot (`@Niko question`) to talk with the Gemini chatbot.
 * This handler only validates and enqueues; the answer is produced by the chat worker (src/queues/chat.ts).
 */
export default createEvent({
    data: { name: 'messageCreate' },
    async run(message, client) {
        if (message.author.bot || !message.guildId || !message.content) return;

        const mention = new RegExp(`^<@!?${client.botId}>\\s*`);
        if (!mention.test(message.content)) return;

        const prompt = message.content.replace(mention, '').trim();
        if (!prompt) {
            await message.reply({ content: 'Hola, soy Niko! ¿En qué puedo ayudarte?' });
            return;
        }

        const waitMs = await client.chatLimiter.hit(`${message.guildId}:${message.author.id}`);
        if (waitMs > 0) {
            await message.reply(
                notice(`${Emojis.error} ¡Más despacio! Vuelve a intentarlo en ${Math.ceil(waitMs / 1000)} s.`, {
                    color: Colors.Warning
                })
            );
            return;
        }

        try {
            await client.chatDispatcher.dispatch({
                guildId: message.guildId,
                channelId: message.channelId,
                messageId: message.id,
                author: {
                    id: message.author.id,
                    displayName: message.member?.nick ?? message.author.globalName ?? message.author.username
                },
                prompt
            });
        } catch (error) {
            client.logger.error('[chat] Could not dispatch message:', error);
            await message.reply({ content: 'Ocurrió un error al generar la respuesta. Intenta de nuevo más tarde.' });
        }
    }
});
