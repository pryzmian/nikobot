import { Queue, Worker } from 'bullmq';
import type { IdleReason } from '../music/types';

export const IDLE_QUEUE_NAME = 'niko-music-idle';

/** Called when a guild's idle timeout fires. Must re-check the player: it may be playing again. */
export type IdleHandler = (guildId: string, reason: IdleReason) => Promise<void>;

/**
 * Schedules "leave the voice channel if still idle" per guild.
 * `schedule` replaces any pending timeout for the guild; `cancel` is a no-op when none is pending.
 */
export interface IdleScheduler {
    start(handler: IdleHandler): Promise<void>;
    schedule(guildId: string, delayMs: number, reason: IdleReason): Promise<void>;
    cancel(guildId: string): Promise<void>;
    close(): Promise<void>;
}

/** No Redis: plain timers. Pending timeouts are lost on restart. */
export class TimerIdleScheduler implements IdleScheduler {
    private readonly timers = new Map<string, NodeJS.Timeout>();
    private handler: IdleHandler | undefined;

    public async start(handler: IdleHandler): Promise<void> {
        this.handler = handler;
    }

    public async schedule(guildId: string, delayMs: number, reason: IdleReason): Promise<void> {
        await this.cancel(guildId);
        const timer = setTimeout(() => {
            this.timers.delete(guildId);
            void this.handler?.(guildId, reason);
        }, delayMs);
        this.timers.set(guildId, timer.unref());
    }

    public async cancel(guildId: string): Promise<void> {
        clearTimeout(this.timers.get(guildId));
        this.timers.delete(guildId);
    }

    public async close(): Promise<void> {
        for (const timer of this.timers.values()) clearTimeout(timer);
        this.timers.clear();
    }
}

interface IdleJobData {
    guildId: string;
    reason: IdleReason;
}

/**
 * Redis: one delayed BullMQ job per guild (job id `idle-<guildId>`). Timeouts survive restarts and
 * redeploys, so a bot that restarts mid-timeout still leaves an idle channel instead of staying forever.
 *
 * The worker runs in the bot process because it needs the live Hoshimi player.
 * With several gateway processes, give each one its own queue name (e.g. per worker id).
 */
export class QueuedIdleScheduler implements IdleScheduler {
    private readonly queue: Queue<IdleJobData>;
    private worker: Worker<IdleJobData> | undefined;

    public constructor(
        private readonly redisUrl: string,
        private readonly onError: (error: unknown) => void
    ) {
        this.queue = new Queue<IdleJobData>(IDLE_QUEUE_NAME, {
            connection: { url: redisUrl },
            defaultJobOptions: { removeOnComplete: true, removeOnFail: 100, attempts: 2, backoff: 10_000 }
        });
    }

    private jobId(guildId: string): string {
        return `idle-${guildId}`;
    }

    public async start(handler: IdleHandler): Promise<void> {
        this.worker = new Worker<IdleJobData>(IDLE_QUEUE_NAME, (job) => handler(job.data.guildId, job.data.reason), {
            connection: { url: this.redisUrl },
            concurrency: 5
        });
        this.worker.on('error', this.onError);
        this.worker.on('failed', (_job, error) => this.onError(error));
        await this.worker.waitUntilReady();
    }

    public async schedule(guildId: string, delayMs: number, reason: IdleReason): Promise<void> {
        // A job id that already exists makes `add` a no-op, so drop the old timeout first to restart the clock.
        await this.cancel(guildId);
        await this.queue.add('idle-disconnect', { guildId, reason }, { jobId: this.jobId(guildId), delay: delayMs });
    }

    public async cancel(guildId: string): Promise<void> {
        // Returns 0 when there is no such job, or when it is already running (locked): both are fine.
        await this.queue.remove(this.jobId(guildId));
    }

    public async close(): Promise<void> {
        await Promise.allSettled([this.worker?.close(), this.queue.close()]);
    }
}
