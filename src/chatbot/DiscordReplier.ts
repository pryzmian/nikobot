import type { ApiHandler } from 'seyfert';

/**
 * The Discord side effects a chat job needs. Built on the REST handler only (no gateway),
 * so the same code runs inside the bot or in a standalone worker process (`src/worker.ts`).
 */
export interface ChatDiscordPort {
    /** Posts one message (at most 2000 chars). With `replyTo`, it is sent as a reply to that message. */
    post(channelId: string, content: string, replyTo?: string): Promise<void>;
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
        async post(channelId, content, replyTo) {
            await rest.proxy.channels(channelId).messages.post({
                body: {
                    content,
                    allowed_mentions: { parse: ['users'], replied_user: false },
                    ...(replyTo ? { message_reference: { message_id: replyTo, fail_if_not_exists: false } } : {})
                }
            });
        },
        startTyping(channelId) {
            void typing(channelId);
            // Discord clears the indicator after ~10s; Gemini can take longer.
            const interval = setInterval(() => void typing(channelId), 8_000);
            return () => clearInterval(interval);
        }
    };
}
