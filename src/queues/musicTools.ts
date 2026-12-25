import { type Job, Queue, QueueEvents, Worker } from 'bullmq';
import type { MusicToolCall, MusicToolPort, MusicToolResult } from '../chatbot/musicTools';

export const MUSIC_TOOLS_QUEUE_NAME = 'niko-music-tools';

/** How long the chat worker waits for the bot; older jobs are skipped so a late "play" never surprises anyone. */
export const MUSIC_TOOL_TIMEOUT_MS = 20_000;

const UNAVAILABLE: MusicToolResult = {
    ok: false,
    message: 'The music service did not answer (the bot may be restarting). Try again in a moment.'
};

/** The bot runs the tools itself (chat worker in the same process, or no Redis). */
export class LocalMusicTools implements MusicToolPort {
    public constructor(private readonly handler: (call: MusicToolCall) => Promise<MusicToolResult>) {}

    public run(call: MusicToolCall): Promise<MusicToolResult> {
        return this.handler(call);
    }

    public async close(): Promise<void> {}
}

/**
 * Standalone chat worker: it has no gateway connection, so tool calls go to the bot through a
 * BullMQ queue and the worker waits for the result (request/response over Redis).
 */
export class QueuedMusicTools implements MusicToolPort {
    private readonly queue: Queue<MusicToolCall, MusicToolResult>;
    private readonly events: QueueEvents;

    public constructor(redisUrl: string) {
        const connection = { url: redisUrl };
        this.queue = new Queue(MUSIC_TOOLS_QUEUE_NAME, { connection });
        this.events = new QueueEvents(MUSIC_TOOLS_QUEUE_NAME, { connection });
    }

    public async run(call: MusicToolCall): Promise<MusicToolResult> {
        await this.events.waitUntilReady();
        const job = await this.queue.add(call.name, call, {
            // Tools have side effects (joining, queueing): never run one twice.
            attempts: 1,
            removeOnComplete: { age: 300 },
            removeOnFail: { age: 300 }
        });
        try {
            return await job.waitUntilFinished(this.events, MUSIC_TOOL_TIMEOUT_MS);
        } catch {
            return UNAVAILABLE;
        }
    }

    public async close(): Promise<void> {
        await Promise.allSettled([this.events.close(), this.queue.close()]);
    }
}

/** Runs in the bot process, next to the Hoshimi players. */
export function createMusicToolWorker(
    redisUrl: string,
    handler: (call: MusicToolCall) => Promise<MusicToolResult>,
    onError: (error: unknown) => void
): Worker<MusicToolCall, MusicToolResult> {
    const worker = new Worker<MusicToolCall, MusicToolResult>(
        MUSIC_TOOLS_QUEUE_NAME,
        async (job: Job<MusicToolCall, MusicToolResult>) => {
            // The chat worker gave up on this call already (bot was down): doing it now would be a surprise.
            if (Date.now() - job.timestamp > MUSIC_TOOL_TIMEOUT_MS) return UNAVAILABLE;
            return handler(job.data);
        },
        { connection: { url: redisUrl }, concurrency: 4 }
    );
    worker.on('error', onError);
    return worker;
}
