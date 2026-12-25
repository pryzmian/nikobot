import type { ApiHandler } from 'seyfert';
import { env } from '../env';
import type { ChatJobDeps, ChatWorkerOptions } from '../queues/chat';
import { ChatService } from './ChatService';
import { createDiscordReplier } from './DiscordReplier';
import { describeGeminiError } from './geminiErrors';
import { MongoHistoryRepository } from './HistoryRepository';
import type { MusicToolPort } from './musicTools';
import { shareCode } from './pastebin';

/** Shared by the bot (`plugins/chatbot.ts`) and the standalone worker (`worker.ts`). */
export function createChatService(logger: Pick<ChatJobDeps['logger'], 'warn' | 'info'>): ChatService {
    return new ChatService(new MongoHistoryRepository(), {
        apiKey: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL,
        apiVersion: env.GEMINI_API_VERSION,
        fallbackModels: env.GEMINI_FALLBACK_MODELS,
        timeoutMs: env.GEMINI_TIMEOUT_MS,
        thinkingBudget: env.GEMINI_THINKING_BUDGET,
        onFallback: (from, to, error) =>
            logger.warn(`[chat] ${from} failed, trying ${to}: ${describeGeminiError(error)}`),
        onToolsRejected: (error) =>
            logger.warn(
                `[chat] Gemini rejected the music tools, answering without them: ${describeGeminiError(error)}`
            ),
        onBadRequest: (model, summary, error) =>
            logger.warn(`[chat] ${model} returned 400 (${summary}): ${describeGeminiError(error)}`),
        onGenerated: (model, ms) => logger.info(`[chat] ${model} answered in ${(ms / 1000).toFixed(1)}s`),
        historyLimit: env.CHATBOT_HISTORY_LIMIT
    });
}

export function createChatJobDeps(
    chatbot: ChatService,
    rest: ApiHandler,
    logger: ChatJobDeps['logger'],
    musicTools?: MusicToolPort
): ChatJobDeps {
    const pastebinKey = env.PASTEBIN_API_KEY;
    return {
        chatbot,
        discord: createDiscordReplier(rest),
        logger,
        musicTools,
        shareCode: pastebinKey
            ? (text) =>
                  shareCode(text, pastebinKey, (error) =>
                      logger.warn('[chat] Could not upload code to Pastebin, it stays in the message:', error)
                  )
            : undefined
    };
}

export function chatWorkerOptions(redisUrl: string): ChatWorkerOptions {
    return {
        redisUrl,
        concurrency: env.CHAT_WORKER_CONCURRENCY,
        limiter: { max: env.CHAT_RATE_MAX, duration: env.CHAT_RATE_WINDOW_MS }
    };
}

/**
 * Logs whether Gemini accepts the configured key and model. Never throws: a bad key should not
 * take music down with it, but it must be obvious in the logs instead of only surfacing as
 * "Ocurrió un error..." in Discord.
 */
export async function verifyGemini(
    chatbot: ChatService,
    logger: ChatJobDeps['logger'] & { info(...args: unknown[]): void }
) {
    try {
        await chatbot.verify();
        logger.info(`[chat] Gemini OK (models: ${chatbot.models.join(' → ')})`);
    } catch (error) {
        logger.error(`[chat] Gemini check FAILED, the chatbot will not answer: ${describeGeminiError(error)}`);
    }
}
