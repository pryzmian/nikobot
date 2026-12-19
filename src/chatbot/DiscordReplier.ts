import type { ApiHandler } from 'seyfert';
import { splitMessage } from '../utils/text';

/**
 * The Discord side effects a chat job needs. Built on the REST handler only (no gateway),
 * so the same code runs inside the bot or in a standalone worker process (`src/worker.ts`).
 */
export interface ChatDiscordPort {
    reply(channelId: string, messageId: string, content: string): Promise<void>;
    /** Shows "Niko is typing..." until the returned function is called. */
    startTyping(channelId: string): () => void;
}

export function createDiscordReplier(rest: ApiHandler): ChatDiscordPort {
    const typing = (channelId: string) =>
        rest.proxy
            .channels(channelId)
            .typing.post()
            .catch(() => null);

    return {
        async reply(channelId, messageId, content) {
            for (const [index, chunk] of splitMessage(content).entries()) {
                await rest.proxy.channels(channelId).messages.post({
                    body: {
                        content: chunk,
                        allowed_mentions: { parse: ['users'], replied_user: false },
                        // Only the first chunk is a reply; the rest follow it.
                        ...(index === 0
                            ? { message_reference: { message_id: messageId, fail_if_not_exists: false } }
                            : {})
                    }
                });
            }
        },
        startTyping(channelId) {
            void typing(channelId);
            // Discord clears the indicator after ~10s; Gemini can take longer.
            const interval = setInterval(() => void typing(channelId), 8_000);
            return () => clearInterval(interval);
        }
    };
}
