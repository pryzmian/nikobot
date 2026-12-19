import { createEvent } from 'seyfert';
import { Colors, Emojis } from '../../constants';
import { infoEmbed } from '../../music/ui';
import { splitMessage } from '../../utils/text';

/** Mention the bot (`@Niko question`) to talk with the Gemini chatbot. */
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
            await message.reply({
                embeds: [
                    infoEmbed(`${Emojis.error} Slow down! Try again in ${Math.ceil(waitMs / 1000)}s.`, Colors.Warning)
                ]
            });
            return;
        }

        await client.channels.typing(message.channelId).catch(() => null);

        try {
            const reply = await client.chatbot.reply(
                message.guildId,
                {
                    id: message.author.id,
                    displayName: message.member?.nick ?? message.author.globalName ?? message.author.username
                },
                prompt
            );

            if (!reply.ok) {
                await message.reply({
                    content:
                        reply.reason === 'blocked'
                            ? 'Lo siento, no puedo responder a eso. Por favor, intenta con otra pregunta.'
                            : 'No se me ocurre nada que decir a eso 🤔'
                });
                return;
            }

            for (const chunk of splitMessage(reply.text)) await message.reply({ content: chunk });
        } catch (error) {
            client.logger.error('[chatbot] Failed to reply:', error);
            await message.reply({ content: 'Ocurrió un error al generar la respuesta. Intenta de nuevo más tarde.' });
        }
    }
});
