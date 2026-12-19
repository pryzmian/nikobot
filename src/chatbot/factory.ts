import type { ApiHandler } from 'seyfert';
import { env } from '../env';
import type { ChatJobDeps, ChatWorkerOptions } from '../queues/chat';
import { ChatService } from './ChatService';
import { createDiscordReplier } from './DiscordReplier';
import { MongoHistoryRepository } from './HistoryRepository';

/** Shared by the bot (`plugins/chatbot.ts`) and the standalone worker (`worker.ts`). */
export function createChatService(): ChatService {
    return new ChatService(new MongoHistoryRepository(), {
        apiKey: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL,
        historyLimit: env.CHATBOT_HISTORY_LIMIT
    });
}

export function createChatJobDeps(chatbot: ChatService, rest: ApiHandler, logger: ChatJobDeps['logger']): ChatJobDeps {
    return { chatbot, discord: createDiscordReplier(rest), logger };
}

export function chatWorkerOptions(redisUrl: string): ChatWorkerOptions {
    return {
        redisUrl,
        concurrency: env.CHAT_WORKER_CONCURRENCY,
        limiter: { max: env.CHAT_RATE_MAX, duration: env.CHAT_RATE_WINDOW_MS }
    };
}
