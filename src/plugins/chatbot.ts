import { createPlugin } from 'seyfert';
import { ChatService } from '../chatbot/ChatService';
import { MongoHistoryRepository } from '../chatbot/HistoryRepository';
import { env } from '../env';
import { MemoryRateLimiter, type RateLimiter, RedisRateLimiter } from '../utils/RateLimiter';
import { infrastructurePlugin } from './infrastructure';

const CHAT_LIMIT = 5;
const CHAT_WINDOW_MS = 30_000;

export const chatbotPlugin = createPlugin({
    name: 'niko:chatbot',
    imports: [infrastructurePlugin],
    client: {
        chatbot: () =>
            new ChatService(new MongoHistoryRepository(), {
                apiKey: env.GEMINI_API_KEY,
                model: env.GEMINI_MODEL,
                historyLimit: env.CHATBOT_HISTORY_LIMIT
            }),
        /** Per-user limiter so a single user can't burn the Gemini quota. */
        chatLimiter: (client): RateLimiter =>
            client.redis
                ? new RedisRateLimiter(client.redis, CHAT_LIMIT, CHAT_WINDOW_MS, 'niko:chat')
                : new MemoryRateLimiter(CHAT_LIMIT, CHAT_WINDOW_MS)
    }
});
