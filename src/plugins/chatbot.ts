import type { Worker } from 'bullmq';
import { createPlugin } from 'seyfert';
import type { ChatService } from '../chatbot/ChatService';
import { chatWorkerOptions, createChatJobDeps, createChatService, verifyGemini } from '../chatbot/factory';
import { env } from '../env';
import { type ChatDispatcher, createChatWorker, InlineChatDispatcher, QueuedChatDispatcher } from '../queues/chat';
import { MemoryRateLimiter, type RateLimiter, RedisRateLimiter } from '../utils/RateLimiter';
import { infrastructurePlugin } from './infrastructure';

const USER_LIMIT = 5;
const USER_WINDOW_MS = 30_000;

let inlineWorker: Worker | undefined;

export const chatbotPlugin = createPlugin({
    name: 'niko:chatbot',
    imports: [infrastructurePlugin],
    client: {
        chatbot: (client) => createChatService(client.logger),
        /** Per-user limiter so a single user can't burn the Gemini quota. */
        chatLimiter: (client): RateLimiter =>
            client.redis
                ? new RedisRateLimiter(client.redis, USER_LIMIT, USER_WINDOW_MS, 'niko:chat')
                : new MemoryRateLimiter(USER_LIMIT, USER_WINDOW_MS),
        /** BullMQ when Redis is configured (retries, global rate limit, separate workers); inline otherwise. */
        chatDispatcher: (client): ChatDispatcher => {
            if (env.REDIS_URL) return new QueuedChatDispatcher(env.REDIS_URL);
            // `chatbot` is installed just above (factories run in key order), but isn't typed on this argument yet.
            const { chatbot } = client as typeof client & { chatbot: ChatService };
            return new InlineChatDispatcher(() => createChatJobDeps(chatbot, client.rest, client.logger));
        }
    },
    setup(client) {
        // Not awaited: startup shouldn't wait on Gemini, the result is only logged.
        void verifyGemini(client.chatbot, client.logger);

        if (!env.REDIS_URL) {
            client.logger.warn('[chat] REDIS_URL not set: chat replies run inline without retries');
            return;
        }
        if (env.CHAT_WORKER_MODE === 'external') {
            client.logger.info('[chat] Jobs are processed by an external worker (pnpm worker)');
            return;
        }

        inlineWorker = createChatWorker(
            createChatJobDeps(client.chatbot, client.rest, client.logger),
            chatWorkerOptions(env.REDIS_URL)
        );
        client.logger.info(`[chat] In-process worker started (concurrency ${env.CHAT_WORKER_CONCURRENCY})`);
    },
    async teardown(client) {
        // Let in-flight replies finish before the process exits.
        await Promise.allSettled([inlineWorker?.close(), client.chatDispatcher.close()]);
    }
});
