import { ApiError } from '@google/genai';
import { type Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import type { ChatAuthor, ChatService, ChatToolbox } from '../chatbot/ChatService';
import type { ChatDiscordPort } from '../chatbot/DiscordReplier';
import { describeGeminiError } from '../chatbot/geminiErrors';
import { MUSIC_TOOL_DECLARATIONS, MUSIC_TOOL_INSTRUCTION, type MusicToolPort } from '../chatbot/musicTools';
import { splitMessage } from '../utils/text';

export const CHAT_QUEUE_NAME = 'niko-chat';

export interface ChatJobData {
    guildId: string;
    channelId: string;
    /** The user's message: replies point at it, and it is the base of the job id (see `chatJobId`). */
    messageId: string;
    author: ChatAuthor;
    prompt: string;
    /** Checkpoint written by the worker, so a retry after a Discord failure never re-asks Gemini. */
    progress?: ChatJobProgress;
}

export interface ChatJobProgress {
    /** The answer Gemini produced (already stored in the conversation history). */
    generated: { text: string; result: ChatJobResult };
    /** How many chunks of `generated.text` were already posted. */
    deliveredChunks: number;
}

/** Persists job progress between attempts (BullMQ: `job.updateData`). */
export type SaveChatProgress = (progress: ChatJobProgress) => Promise<void>;

export type ChatJobResult = 'replied' | 'blocked' | 'empty';

export interface ChatJobDeps {
    chatbot: ChatService;
    discord: ChatDiscordPort;
    /** Lets the chatbot play music. Without it the chatbot can only talk. */
    musicTools?: MusicToolPort;
    /** Replaces long code blocks with links to them. Never throws. Without it the code stays in the message. */
    shareCode?: (text: string) => Promise<string>;
    logger: { info(...args: unknown[]): void; warn(...args: unknown[]): void; error(...args: unknown[]): void };
}

const MESSAGES = {
    blocked: 'Lo siento, no puedo responder a eso. Por favor, intenta con otra pregunta.',
    empty: 'No se me ocurre nada que decir a eso 🤔',
    failed: 'Ocurrió un error al generar la respuesta. Intenta de nuevo más tarde.'
} as const;

/**
 * Generates the answer and posts it. Throws on failures so the caller can retry.
 *
 * Generating (Gemini + history write) and delivering (Discord) are checkpointed separately:
 * once an answer exists (its long code already uploaded) it is saved with `save`, and each posted chunk advances
 * `deliveredChunks`. A retry caused by a Discord error resumes delivery instead of generating a second answer.
 */
export async function processChatJob(
    data: ChatJobData,
    deps: ChatJobDeps,
    save: SaveChatProgress = async () => {}
): Promise<ChatJobResult> {
    const stopTyping = deps.discord.startTyping(data.channelId);
    try {
        let progress = data.progress;

        if (!progress) {
            const reply = await deps.chatbot.reply(data.guildId, data.author, data.prompt, musicToolbox(data, deps));
            progress = {
                generated: reply.ok
                    ? { text: deps.shareCode ? await deps.shareCode(reply.text) : reply.text, result: 'replied' }
                    : { text: MESSAGES[reply.reason], result: reply.reason },
                deliveredChunks: 0
            };
            await save(progress);
        }

        const chunks = splitMessage(progress.generated.text);
        for (let index = progress.deliveredChunks; index < chunks.length; index++) {
            // Only the first chunk is a reply to the user's message; the rest follow it.
            await deps.discord.post(data.channelId, chunks[index], index === 0 ? data.messageId : undefined);
            progress = { ...progress, deliveredChunks: index + 1 };
            await save(progress);
        }

        return progress.generated.result;
    } finally {
        stopTyping();
    }
}

/** The music tools, bound to the author of this message and its channel. */
function musicToolbox(data: ChatJobData, deps: ChatJobDeps): ChatToolbox | undefined {
    const tools = deps.musicTools;
    if (!tools) return undefined;
    return {
        declarations: MUSIC_TOOL_DECLARATIONS,
        instruction: MUSIC_TOOL_INSTRUCTION,
        execute: async (name, args) => {
            const context = {
                guildId: data.guildId,
                textChannelId: data.channelId,
                userId: data.author.id,
                displayName: data.author.displayName
            };
            const result = await tools.run({ name, args, context });
            deps.logger.info(
                `[chat] Tool ${name}(${JSON.stringify(args)}) → ${result.ok ? 'ok' : 'failed'}: ${result.message}`
            );
            return result;
        }
    };
}

/** Tells the user their message could not be answered. Never throws. */
export async function sendChatFailure(data: ChatJobData, deps: ChatJobDeps): Promise<void> {
    await deps.discord.post(data.channelId, MESSAGES.failed, data.messageId).catch(() => null);
}

/** Job id for a Discord message: dedupes gateway re-deliveries of the same message. */
export function chatJobId(messageId: string): string {
    return `chat-${messageId}`;
}

/** Where a chat message goes: straight to Gemini (no Redis) or through the BullMQ queue. */
export interface ChatDispatcher {
    dispatch(data: ChatJobData): Promise<void>;
    close(): Promise<void>;
}

/** No Redis: answer in-process, with no retries. */
export class InlineChatDispatcher implements ChatDispatcher {
    public constructor(private readonly deps: () => ChatJobDeps) {}

    public async dispatch(data: ChatJobData): Promise<void> {
        const deps = this.deps();
        // Not awaited by the gateway handler's caller chain: a slow model must not block other events.
        void processChatJob(data, deps).catch(async (error: unknown) => {
            deps.logger.error(`[chat] Inline reply failed: ${describeGeminiError(error)}`, error);
            await sendChatFailure(data, deps);
        });
    }

    public async close(): Promise<void> {}
}

export class QueuedChatDispatcher implements ChatDispatcher {
    private readonly queue: Queue<ChatJobData, ChatJobResult>;

    public constructor(redisUrl: string) {
        this.queue = new Queue<ChatJobData, ChatJobResult>(CHAT_QUEUE_NAME, {
            connection: { url: redisUrl },
            defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 5_000 },
                removeOnComplete: 200,
                removeOnFail: 1_000
            }
        });
    }

    public async dispatch(data: ChatJobData): Promise<void> {
        // BullMQ rejects custom job ids that look like integers ("Custom Id cannot be integers"),
        // and Discord snowflakes are all digits, so the id needs a non-numeric prefix.
        await this.queue.add('reply', data, { jobId: chatJobId(data.messageId) });
    }

    public close(): Promise<void> {
        return this.queue.close();
    }
}

export interface ChatWorkerOptions {
    redisUrl: string;
    /** Jobs processed at the same time by this worker. */
    concurrency: number;
    /** Global cap across all workers, e.g. the Gemini requests-per-minute quota. */
    limiter: { max: number; duration: number };
}

/** HTTP statuses worth retrying; any other 4xx is a request problem that a retry won't fix. */
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export function createChatWorker(deps: ChatJobDeps, options: ChatWorkerOptions): Worker<ChatJobData, ChatJobResult> {
    const connection = { url: options.redisUrl };
    // Used only for `rateLimit()`, which pauses every worker of the queue, not just this one.
    const queue = new Queue(CHAT_QUEUE_NAME, { connection });

    const worker = new Worker<ChatJobData, ChatJobResult>(
        CHAT_QUEUE_NAME,
        async (job: Job<ChatJobData, ChatJobResult>) => {
            try {
                return await processChatJob(job.data, deps, (progress) => job.updateData({ ...job.data, progress }));
            } catch (error) {
                if (error instanceof ApiError) {
                    if (error.status === 429) {
                        // Quota hit: pause the whole queue and put this job back without spending an attempt.
                        await queue.rateLimit(60_000);
                        throw Worker.RateLimitError();
                    }
                    if (!RETRYABLE_STATUSES.has(error.status)) {
                        throw new UnrecoverableError(describeGeminiError(error));
                    }
                }
                throw error;
            }
        },
        { connection, concurrency: options.concurrency, limiter: options.limiter }
    );

    worker.on('failed', (job, error) => {
        if (!job) return;
        const final = error instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
        const summary = `[chat] Job ${job.id} failed (attempt ${job.attemptsMade}/${job.opts.attempts ?? 1}): ${describeGeminiError(error)}`;
        if (final) {
            // Log the stack too: this is the only place the cause of the user's error message is visible.
            deps.logger.error(`${summary} (giving up, user notified)`, error);
            void sendChatFailure(job.data, deps);
        } else {
            deps.logger.warn(`${summary} (will retry)`);
        }
    });

    worker.on('completed', (job, result) => {
        // `timestamp` = enqueued, `processedOn` = picked up by a worker (latest attempt), `finishedOn` = done.
        const seconds = (from?: number, to?: number) => (from && to ? `${((to - from) / 1000).toFixed(1)}s` : '?');
        deps.logger.info(
            `[chat] Job ${job.id} ${result} in ${seconds(job.timestamp, job.finishedOn)} ` +
                `(waited ${seconds(job.timestamp, job.processedOn)} in queue, attempt ${job.attemptsMade})`
        );
    });
    worker.on('error', (error) => deps.logger.error('[chat] Worker error:', error));
    worker.on('closed', () => void queue.close());

    return worker;
}
