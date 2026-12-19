import mongoose from 'mongoose';
import { ApiHandler, Logger } from 'seyfert';
import { chatWorkerOptions, createChatJobDeps, createChatService, verifyGemini } from './chatbot/factory';
import { env } from './env';
import { createChatWorker } from './queues/chat';
import { QueuedMusicTools } from './queues/musicTools';

/**
 * Standalone chat worker: `pnpm worker` (set CHAT_WORKER_MODE=external on the bot).
 * Scale it horizontally; the BullMQ limiter keeps the Gemini budget global across all instances.
 * It only needs MongoDB, Redis, Gemini and the bot token (for REST replies). No gateway connection.
 */
async function main() {
    const logger = new Logger({ name: '[ChatWorker]', active: true });

    if (!env.REDIS_URL) {
        logger.fatal('REDIS_URL is required to run the chat worker');
        process.exit(1);
    }

    await mongoose.connect(env.MONGODB_URI);
    logger.info('Connected to MongoDB');

    const chatbot = createChatService(logger);
    await verifyGemini(chatbot, logger);

    const rest = new ApiHandler({ token: env.DISCORD_TOKEN });
    // Music tool calls are run by the bot (it owns the voice connections); this worker only forwards them.
    const musicTools = new QueuedMusicTools(env.REDIS_URL);
    const worker = createChatWorker(
        createChatJobDeps(chatbot, rest, logger, musicTools),
        chatWorkerOptions(env.REDIS_URL)
    );
    await worker.waitUntilReady();
    logger.info(`Processing chat jobs (concurrency ${env.CHAT_WORKER_CONCURRENCY})`);

    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        process.once(signal, async () => {
            logger.info(`Received ${signal}, finishing active jobs...`);
            await worker.close();
            await musicTools.close();
            await mongoose.disconnect();
            process.exit(0);
        });
    }
}

main().catch((error) => {
    console.error('Chat worker failed to start:', error);
    process.exit(1);
});
